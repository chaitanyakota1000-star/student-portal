const mongoose = require('mongoose');

const attendanceRecordSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true
    },
    status: {
      type: String,
      enum: ['Present', 'Absent', 'Late'],
      required: true
    }
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true
    },
    section: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    date: {
      type: Date,
      required: true
    },
    sessionSlot: {
      type: String,
      required: true,
      trim: true
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    markedByName: {
      type: String,
      trim: true,
      default: null
    },
    isPublished: {
      type: Boolean,
      default: true
    },
    records: [attendanceRecordSchema]
  },
  { timestamps: true }
);

attendanceSchema.index(
  { course: 1, section: 1, date: 1, sessionSlot: 1 },
  { unique: true }
);

module.exports = mongoose.model('Attendance', attendanceSchema);
