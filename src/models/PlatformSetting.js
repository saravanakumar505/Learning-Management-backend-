const mongoose = require('mongoose');

const platformSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    platformName: {
      type: String,
      default: 'LearnForge',
    },
    supportEmail: {
      type: String,
      default: 'support@learnforge.edu',
    },
    allowTrainerApplications: {
      type: Boolean,
      default: true,
    },
    requireCourseApproval: {
      type: Boolean,
      default: true,
    },
    enablePayments: {
      type: Boolean,
      default: true,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    maintenanceMode: {
      type: Boolean,
      default: false,
    },
    certificateIssuerTitle: {
      type: String,
      default: 'Director of Academic Programs',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PlatformSetting', platformSettingSchema);

