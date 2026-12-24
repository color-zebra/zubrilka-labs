db.apartments
  .find(
    {
      city: 'Сочи',
      pets: true,
      amenities: {
        $all: ['кондиционер', 'парковка']
      },
      price: { $lte: 3000 }
    },
    { _id: 0, title: 1, price: 1 }
  )
  .sort({ price: 1, _id: 1 })
  .limit(5)
