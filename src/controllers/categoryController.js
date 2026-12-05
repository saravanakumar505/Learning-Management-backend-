const Category = require('../models/Category');
const Course = require('../models/Course');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const getCategories = asyncHandler(async (req, res) => {
  const includeInactive = req.user?.role === 'admin' && req.query.all === 'true';
  const filter = includeInactive ? {} : { isActive: true };

  const categories = await Category.find(filter).sort({ name: 1 }).lean();

  const counts = await Course.aggregate([
    { $match: { status: 'published' } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));

  const enriched = categories.map((cat) => ({
    ...cat,
    courseCount: countMap.get(cat._id.toString()) || 0,
  }));

  res.json(new ApiResponse(200, enriched));
});

const createCategory = asyncHandler(async (req, res) => {
  const { name, description, icon } = req.body;
  if (!name || !name.trim()) {
    throw new ApiError(400, 'Category name is required.');
  }

  const category = await Category.create({
    name: name.trim(),
    description: description || '',
    icon: icon || 'BookOpen',
  });

  res.status(201).json(new ApiResponse(201, category, 'Category created.'));
});

const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await Category.findById(id);
  if (!category) {
    throw new ApiError(404, 'Category not found.');
  }

  const { name, description, icon, isActive } = req.body;
  if (name !== undefined) category.name = name;
  if (description !== undefined) category.description = description;
  if (icon !== undefined) category.icon = icon;
  if (isActive !== undefined) category.isActive = isActive;

  await category.save();
  res.json(new ApiResponse(200, category, 'Category updated.'));
});

const deleteCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const inUse = await Course.countDocuments({ category: id });
  if (inUse > 0) {
    throw new ApiError(
      400,
      `Cannot delete category used by ${inUse} course(s). Reassign them first.`
    );
  }

  const deleted = await Category.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Category not found.');
  }
  res.json(new ApiResponse(200, null, 'Category deleted.'));
});

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};

