const ApiError = require('../utils/ApiError');

const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const formatted = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return next(
      new ApiError(400, formatted[0]?.message || 'Validation failed', formatted)
    );
  }
  req[source] = result.data;
  next();
};

module.exports = validate;

