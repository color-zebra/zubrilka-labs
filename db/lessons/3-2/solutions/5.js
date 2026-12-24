db.apartments.aggregate([
  {
    $match: {
      city: 'Казань',
      'rating.count': { $gte: 10 }
    }
  },
  { $unwind: '$amenities' },
  {
    $group: {
      _id: '$amenities',
      apartments: { $sum: 1 },
      price: { $max: '$price' }
    }
  },
  { $sort: { apartments: -1 } }
])
