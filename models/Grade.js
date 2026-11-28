const mongoose = require('mongoose');

const subjectGradeSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null
    },
    courseCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    courseTitle: {
      type: String,
      required: true,
      trim: true
    },
    credits: {
      type: Number,
      required: true,
      min: 0
    },
    gradeLetter: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    gradePoints: {
      type: Number,
      required: true,
      min: 0,
      max: 10
    },
    verifiedBy: {
      type: String,
      trim: true,
      default: null
    }
  },
  { _id: true }
);

const gradeSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true
    },
    semester: {
      type: Number,
      required: true,
      min: 1
    },
    academicYear: {
      type: String,
      trim: true,
      default: null
    },
    sgpa: {
      type: Number,
      default: null,
      min: 0,
      max: 10
    },
    cgpa: {
      type: Number,
      default: null,
      min: 0,
      max: 10
    },
    earnedCredits: {
      type: Number,
      default: 0,
      min: 0
    },
    subjects: [subjectGradeSchema],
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
      default: true
    }
  },
  { timestamps: true }
);

gradeSchema.index({ student: 1, semester: 1 }, { unique: true });

module.exports = mongoose.model('Grade', gradeSchema);
