#!/usr/bin/env bash
# Проба возможностей кластера: на что способен этот компьютер и за сколько. Для авторов и CI.
cd ~/tours || exit 1
now() { date +%s; }
api=http://tours.example
code() { curl -s -m 5 -o /dev/null -w '%{http_code}' "$1"; }
since() { echo "$1: $(($(now) - start)) с"; }
wait_for() { local limit=$1; shift; start=$(now); until "$@"; do sleep 1; [ $(($(now) - start)) -lt "$limit" ] || return 1; done; }
lab() { kubectl get --raw "/api/v1/namespaces/tours/pods/$1:9090/proxy/$2"; }
pod() { kubectl get pods -l app="$1" -o name | head -1 | cut -d/ -f2; }
restarts() { kubectl get pods -l app="$1" -o jsonpath='{.items[*].status.containerStatuses[0].restartCount}' | tr ' ' '+' | sed 's/$/\n/' | bc; }

rm -rf ./* && cp -r /usr/lib/lab/healthy/. .
kubectl delete ns tours >/dev/null 2>&1
start=$(now); kubectl create ns tours >/dev/null; bash deploy.sh >/dev/null || exit 1; since "Выкатка"
wait_for 20 test "$(code $api/)" = 200; echo "Страница: $(code $api/), бронь: $(curl -s -X POST $api/api/bookings -d '{"walk":"roofs","guest":"Дарина"}')"
start=$(now); kubectl delete ns tours >/dev/null; kubectl create ns tours >/dev/null; bash deploy.sh >/dev/null || exit 1; since "Полный сброс с выкаткой"

echo "— Зависание"
lab "$(pod site)" hang >/dev/null
wait_for 60 sh -c "kubectl get events --field-selector reason=Killing | grep -q site" && since "Зависшую копию перезапускают"

echo "— Память"
leak=$(pod api); lab "$leak" leak >/dev/null
wait_for 60 sh -c "kubectl get pod $leak -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}' | grep -q ." && since "Утечку останавливают"
kubectl get pod "$leak" -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason} {.status.containerStatuses[0].lastState.terminated.exitCode}{"\n"}'

echo "— Автомасштабирование"
cat <<'END' | kubectl apply -f - >/dev/null
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: price }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: price }
  minReplicas: 2
  maxReplicas: 6
  metrics: [{ type: Resource, resource: { name: cpu, target: { type: Utilization, averageUtilization: 70 } } }]
END
wait_for 90 sh -c "kubectl get hpa price --no-headers | grep -vq unknown" && since "Первый замер"
node -e '
  const until = Date.now() + 90e3; let ok = 0, bad = 0;
  const one = async () => { try { (await fetch("http://tours.example/price?walk=roofs")).ok ? ok++ : bad++; } catch { bad++; } };
  const timer = setInterval(() => { if (Date.now() > until) { clearInterval(timer); setTimeout(() => { console.log(`Поток: ответов ${ok}, ошибок ${bad}`); process.exit(); }, 1000); } else one(); }, 10);' &
wait_for 90 sh -c "[ \$(kubectl get deploy price -o jsonpath='{.status.readyReplicas}') -gt 2 ]" && since "Копий стало больше"
wait_for 90 sh -c "[ \$(kubectl get deploy price -o jsonpath='{.status.readyReplicas}') -ge 5 ]" && since "Копий пять"
kubectl get hpa price; wait

echo "— Сетевое правило"
cat <<'END' | kubectl apply -f - >/dev/null
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: sms }
spec: { podSelector: { matchLabels: { app: sms } }, policyTypes: [Egress], egress: [{ to: [{ podSelector: { matchLabels: { app: api } } }] }] }
END
sleep 12; kubectl logs deploy/sms --since=6s | sort | uniq -c
echo "— Номера нет"
kubectl set image deploy/site site=registry.tours.example/site:9.9.9 >/dev/null; sleep 6; kubectl get events | grep -m1 'Failed to pull'
echo "— Узел"
kubectl top node; kubectl top pods; kubectl version | tail -1; uname -m; stat -fc %T /sys/fs/cgroup
