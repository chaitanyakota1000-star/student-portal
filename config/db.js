const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/student_portal';
  await mongoose.connect(uri);
  return mongoose.connection;
}

module.exports = connectDB;
