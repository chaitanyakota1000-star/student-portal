const mongoose = require('mongoose');

const studentProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    rollNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true
    },
    fullName: {
      type: String,
      required: true,
      trim: true
    },
    program: {
      type: String,
      trim: true,
      default: null
    },
    department: {
      type: String,
      trim: true,
      default: null
    },
    year: {
      type: String,
      trim: true,
      default: null
    },
    semester: {
      type: Number,
      min: 1,
      max: 12,
      default: null
    },
    section: {
      type: String,
      trim: true,
      uppercase: true,
      default: null
    },
    bloodGroup: {
      type: String,
      trim: true,
      default: null
    },
    hostel: {
      type: String,
      trim: true,
      default: null
    },
    phone: {
      type: String,
      trim: true,
      default: null
    },
    academicYear: {
      type: String,
      trim: true,
      default: null
    },
    totalRequiredCredits: {
      type: Number,
      default: null
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    isPublished: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('StudentProfile', studentProfileSchema);
