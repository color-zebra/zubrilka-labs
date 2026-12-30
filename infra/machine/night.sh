#!/bin/bash
# Одна ночь: выполняет по очереди всё, что записано на машине в расписание (таймеры systemd). Ждать до утра не нужно.
# logrotate сверяется с датами прошлых прогонов — отодвигаем их на сутки назад.
yesterday=$(date -d yesterday +%Y-%-m-%-d-%-H:%-M:%-S)
[ ! -f /var/lib/logrotate/status ] || sed -i -E "s/ [0-9]{4}-[0-9:-]+$/ $yesterday/" /var/lib/logrotate/status
systemctl list-timers --no-legend --no-pager --output=json 2>/dev/null | node -e '
  const timers = JSON.parse(require("fs").readFileSync(0, "utf8"));
  // По часам на циферблате, как это было бы ночью. next — микросекунды.
  const clock = ({ next }) => (next ?? 0) % 86_400_000_000;
  const units = timers.sort((a, b) => clock(a) - clock(b)).map(({ activates }) => activates);
  for (const unit of new Set(units)) if (!/^systemd-/.test(unit)) console.log(unit);
' | while read -r unit; do
  # systemd не даёт запускать службу чаще пяти раз за десять секунд, а у нас за минуту проходит неделя.
  systemctl reset-failed "$unit" 2>/dev/null
  if systemctl start "$unit" </dev/null; then echo "$unit: выполнено"; else echo "$unit: не удалось, смотрите journalctl -u $unit"; fi
done
exit 0
