/** JSON-схема ответа. */
const LISTING_FORMAT = {
  type: 'object',
  properties: {
    rooms: { type: ['integer', 'null'] },
    area: { type: ['number', 'null'] },
    floor: { type: ['integer', 'null'] },
    floors: { type: ['integer', 'null'] },
    price: { type: ['integer', 'null'] },
    pets: { enum: ['yes', 'no', 'unknown'] },
  },
  required: ['rooms', 'area', 'floor', 'floors', 'price', 'pets'],
};
