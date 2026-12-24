db.apartments.updateMany(
  { amenities: 'Wi-Fi' },
  { $set: { 'amenities.$': 'интернет' } }
)
