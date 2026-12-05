const { z } = require('zod');

const courseCreateSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(150),
  shortDescription: z.string().trim().min(10, 'Short description must be at least 10 characters').max(300),
  description: z.string().trim().min(20, 'Description must be at least 20 characters').max(5000),
  category: z.string().min(1, 'Category is required'),
  thumbnail: z.string().trim().optional().default(''),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced', 'All Levels']).optional().default('Beginner'),
  language: z.string().trim().optional().default('English'),
  price: z.coerce.number().min(0, 'Price must be 0 or greater').optional().default(0),
  duration: z.coerce.number().min(0).optional().default(0),
  learningObjectives: z.array(z.string().trim()).optional().default([]),
  prerequisites: z.array(z.string().trim()).optional().default([]),
  requirements: z.array(z.string().trim()).optional().default([]),
  tags: z.array(z.string().trim()).optional().default([]),
});

const courseUpdateSchema = courseCreateSchema.partial();

const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional().default(''),
  comment: z.string().trim().min(5, 'Review comment must be at least 5 characters').max(1500),
});

module.exports = {
  courseCreateSchema,
  courseUpdateSchema,
  reviewSchema,
};

