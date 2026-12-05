const mongoose = require('mongoose');

const resourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    fileType: { type: String, default: 'file' },
  },
  { _id: true }
);

const lessonSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    section: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Lesson title is required'],
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    type: {
      type: String,
      enum: ['video', 'text', 'pdf', 'resource'],
      default: 'video',
    },
    videoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    content: {
      type: String,
      default: '',
    },
    fileUrl: {
      type: String,
      trim: true,
      default: '',
    },
    resources: {
      type: [resourceSchema],
      default: [],
    },
    duration: {
      type: Number,
      default: 10, // minutes
      min: 0,
    },
    order: {
      type: Number,
      default: 0,
    },
    isPreview: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

lessonSchema.index({ section: 1, order: 1 });

module.exports = mongoose.model('Lesson', lessonSchema);

