const mongoose = require('mongoose');

const timetableSchema = new mongoose.Schema(
  {
    section: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    semester: {
      type: Number,
      min: 1,
      default: null
    },
    academicYear: {
      type: String,
      trim: true,
      default: null
    },
    blockInfo: {
      type: String,
      trim: true,
      default: null
    },
    slotPattern: {
      type: String,
      trim: true,
      default: null
    },
    dayOfWeek: {
      type: String,
      enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      required: true
    },
    startTime: {
      type: String,
      required: true,
      trim: true
    },
    endTime: {
      type: String,
      trim: true,
      default: null
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null
    },
    courseCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: null
    },
    courseTitle: {
      type: String,
      required: true,
      trim: true
    },
    room: {
      type: String,
      trim: true,
      default: null
    },
    faculty: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FacultyProfile',
      default: null
    },
    facultyName: {
      type: String,
      trim: true,
      default: null
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    uploadedByName: {
      type: String,
      trim: true,
      default: null
    },
    isPublished: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

timetableSchema.index({ section: 1, dayOfWeek: 1, startTime: 1 });

module.exports = mongoose.model('Timetable', timetableSchema);
