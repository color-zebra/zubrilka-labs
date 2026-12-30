/** user — кто прислал запрос: сервер узнал его по ключу. */
export function addContract(server: McpServer, user: User) {
  server.registerTool('my_contract', {
    description: 'Показывает договор аренды того, кто спрашивает: сколько он платит за квартиру, какой залог и до какого числа договор.',
    annotations: { readOnlyHint: true },
  }, () => safely(() => {
    if (user === GUEST) return refuse('Договор видит только жилец. Нужно войти в «Ключ».');
    return say(contractOf(user.id) ?? 'Договора нет.');
  }));
}
