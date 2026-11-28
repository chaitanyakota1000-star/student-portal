const mongoose = require('mongoose');

const certificateSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true
    },
    type: {
      type: String,
      enum: ['GRADE_CARD', 'NPTEL', 'GATE'],
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    subtitle: {
      type: String,
      trim: true,
      default: null
    },
    credentialId: {
      type: String,
      trim: true,
      default: null
    },
    issuingAuthority: {
      type: String,
      trim: true,
      default: null
    },
    issueDate: {
      type: String,
      trim: true,
      default: null
    },
    semester: {
      type: Number,
      default: null
    },
    sgpa: {
      type: Number,
      default: null
    },
    totalCredits: {
      type: Number,
      default: null
    },
    nptelScore: {
      type: Number,
      default: null
    },
    nptelTier: {
      type: String,
      trim: true,
      default: null
    },
    gateScore: {
      type: Number,
      default: null
    },
    gateRank: {
      type: Number,
      default: null
    },
    gateYear: {
      type: Number,
      default: null
    },
    gatePaper: {
      type: String,
      trim: true,
      default: null
    },
    filePath: {
      type: String,
      default: null
    },
    originalFileName: {
      type: String,
      default: null
    },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending'
    },
    isPublished: {
      type: Boolean,
      default: false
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
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Certificate', certificateSchema);
