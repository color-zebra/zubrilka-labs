db.forms.updateOne(
  { _id: 'vet', version: 7 },
  {
    $push: {
      questions: {
        type: 'photo',
        text: 'Снимок ветпаспорта',
        maxFiles: 2
      }
    },
    $inc: { version: 1 }
  }
)
