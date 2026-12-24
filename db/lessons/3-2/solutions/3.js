db.apartments.updateOne(
  { _id: 20, 'reviews.booking': { $ne: 1784900 } },
  {
    $push: {
      reviews: {
        $each: [{
          booking: 1784900,
          rating: 4,
          text: 'Тихо и чисто'
        }],
        $slice: -3
      }
    },
    $inc: { 'rating.count': 1 }
  }
)
