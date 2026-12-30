// Администратор банка меняет человеку роль на странице ролей: node role.mjs <копия> <человек> <роль>
const [copy, person, role] = process.argv.slice(2);
const send = (method, path, body, cookie = "") =>
  fetch(`http://${copy}:3000${path}`, { method, headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
const { session } = await (await send("POST", "/login/company", { email: "user3012@otrog.example" })).json();
const answer = await send("PATCH", `/company/people/${person}/role`, { role }, `session=${session}`);
if (answer.status !== 204) throw new Error(`Роль не сменилась: ${answer.status} ${await answer.text()}`);
