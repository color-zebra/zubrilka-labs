export function addCancel(server: McpServer, user: User) {
  server.registerTool('cancel_visit', {
    description: 'Предлагает отменить просмотр квартиры, на который записан жилец. Отменится он, когда жилец подтвердит это на сайте.',
    annotations: { destructiveHint: true },
  }, () => safely(() => {
    const visit = plannedVisit(user.id);
    if (!visit) return refuse('Просмотров, которые можно отменить, нет.');
    const id = propose(user.id, visit.id);
    return say(`Просмотр пока не отменён: ${visit.address}, ${visit.day}. Предложение № ${id} ждёт, жилец должен подтвердить его на сайте.`);
  }));
}

/** Человек нажал на сайте «Подтвердить». true — просмотр отменён сейчас. */
export function confirmCancel(id: number, user: User): boolean {
  const proposal = db.prepare(`UPDATE proposals SET status = 'done' WHERE id = ? AND user = ? AND status = 'waiting' RETURNING visit`).get(id, user.id);
  if (!proposal) return false;
  cancelVisit(Number(proposal.visit));
  return true;
}
