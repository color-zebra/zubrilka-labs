/** Общий вид страничек. */
export const page = (title: string, body: string) => `<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>
  body { font: 18px/1.5 system-ui; max-width: 34rem; margin: 2rem auto; padding: 0 1rem; color: #1c2430 }
  h1 { font-size: 1.7rem; line-height: 1.3; overflow-wrap: anywhere }
  section { border-top: 1px solid #d5dae3; padding: .8rem 0 }
  button, input { font: inherit; padding: .3rem .7rem }
  .main { background: #1d5fd0; color: #fff; border: 0; border-radius: 8px }
  small { color: #5b6577 }
</style>
<script>
  const send = async (path, body) => {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await response.json();
    if (response.ok) return answer;
    alert(answer.title ?? 'Сервер ответил ' + response.status);
  };
</script>
${body}</html>`;
