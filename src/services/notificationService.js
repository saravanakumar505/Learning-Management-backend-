const Notification = require('../models/Notification');
const { emitToUser } = require('../sockets');

const createNotification = async ({
  recipient,
  type = 'system',
  title,
  message,
  link = '',
  metadata = {},
}) => {
  if (!recipient) return null;

  const notification = await Notification.create({
    recipient,
    type,
    title,
    message,
    link,
    metadata,
  });

  emitToUser(recipient, 'notification:new', notification.toObject());
  return notification;
};

const createBulkNotifications = async (recipients, payload) => {
  if (!Array.isArray(recipients) || recipients.length === 0) return [];
  const docs = recipients.map((recipient) => ({
    recipient,
    ...payload,
  }));
  const created = await Notification.insertMany(docs);
  created.forEach((n) => {
    emitToUser(n.recipient, 'notification:new', n.toObject());
  });
  return created;
};

module.exports = { createNotification, createBulkNotifications };

