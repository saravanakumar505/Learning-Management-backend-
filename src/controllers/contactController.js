const ContactMessage = require('../models/ContactMessage');
const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const submitContactMessage = asyncHandler(async (req, res) => {
  const { name, email, subject, message } = req.body;
  const created = await ContactMessage.create({
    name,
    email,
    subject,
    message,
  });
  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        created,
        'Thank you for reaching out! Our team will respond shortly.'
      )
    );
});

const getContactMessages = asyncHandler(async (_req, res) => {
  const messages = await ContactMessage.find().sort({ createdAt: -1 }).lean();
  res.json(new ApiResponse(200, messages));
});

const updateContactMessageStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!['new', 'read', 'resolved'].includes(status)) {
    throw new ApiError(400, 'Invalid status.');
  }
  const msg = await ContactMessage.findByIdAndUpdate(
    id,
    { status },
    { new: true }
  );
  if (!msg) throw new ApiError(404, 'Message not found.');
  res.json(new ApiResponse(200, msg, 'Status updated.'));
});

module.exports = {
  submitContactMessage,
  getContactMessages,
  updateContactMessageStatus,
};

