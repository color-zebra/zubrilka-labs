export function addSearch(server: McpServer) {
  server.registerTool('search_flats', {
    description: 'Ищет свободные квартиры сервиса аренды «Ключ». Показывает адрес, площадь, плату и можно ли с животными.',
    inputSchema: z.object({
      rooms: z.number().int().min(1).max(4).describe('Сколько комнат, от 1 до 4'),
      maxPrice: z.number().int().positive().optional().describe('Самая большая плата в месяц, рубли'),
    }),
    annotations: { readOnlyHint: true },
  }, (wish) => safely(() => say(listOf(findFlats(wish)))));
}
