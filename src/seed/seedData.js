const path = require('path');
const User = require('../models/User');
const Category = require('../models/Category');
const Course = require('../models/Course');
const Section = require('../models/Section');
const Lesson = require('../models/Lesson');
const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Review = require('../models/Review');
const Certificate = require('../models/Certificate');
const Notification = require('../models/Notification');
const Payment = require('../models/Payment');
const PlatformSetting = require('../models/PlatformSetting');
const { connectDB, disconnectDB } = require('../config/db');

// Distinct, curated high-resolution learning & technology photographs
const COURSE_THUMBNAILS = {
  mern: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1000&q=80',
  uiux: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?auto=format&fit=crop&w=1000&q=80',
  dataScience: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1000&q=80',
  cloud: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1000&q=80',
  cyber: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1000&q=80',
  product: 'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=1000&q=80',
  reactNative: 'https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?auto=format&fit=crop&w=1000&q=80',
  pendingCourse: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=80',
};

const AVATARS = {
  admin: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=256&q=80',
  trainer1: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&q=80',
  trainer2: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=256&q=80',
  trainer3: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=256&q=80',
  student1: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80',
  student2: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=256&q=80',
};

// Standard HTML5 sample videos (reliable public creative-commons MP4 streams)
const SAMPLE_VIDEOS = [
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
];

const seedDatabase = async () => {
  const platformName = process.env.PLATFORM_NAME || 'LearnForge';

  await PlatformSetting.findOneAndUpdate(
    { key: 'default' },
    {
      platformName,
      supportEmail: 'support@learnforge.edu',
      allowTrainerApplications: true,
      requireCourseApproval: true,
      enablePayments: true,
      currency: 'INR',
      maintenanceMode: false,
      certificateIssuerTitle: 'Director of Academic Programs',
    },
    { upsert: true, new: true }
  );

  // 1. Users
  const admin = await User.create({
    name: 'Dr. Arjun Mehta',
    email: 'admin@learnforge.edu',
    password: 'Password123',
    role: 'admin',
    status: 'active',
    isEmailVerified: true,
    avatar: AVATARS.admin,
    headline: 'Platform Administrator & Academic Director',
    bio: 'Leading digital learning infrastructure and academic quality across LearnForge.',
    location: 'Bengaluru, India',
  });

  const trainer1 = await User.create({
    name: 'Elena Rostova',
    email: 'trainer@learnforge.edu',
    password: 'Password123',
    role: 'trainer',
    status: 'active',
    isEmailVerified: true,
    avatar: AVATARS.trainer1,
    headline: 'Principal Full-Stack Architect & MERN Mentor',
    bio: '12+ years building distributed web systems with Node.js, React, and MongoDB. Taught over 25,000 engineers worldwide.',
    location: 'San Francisco, USA',
    trainerApplication: {
      status: 'approved',
      expertise: 'Full-Stack Web Development, System Architecture',
      experienceYears: 12,
      portfolioUrl: 'https://elenarostova.dev',
    },
  });

  const trainer2 = await User.create({
    name: 'Marcus Vance',
    email: 'marcus@learnforge.edu',
    password: 'Password123',
    role: 'trainer',
    status: 'active',
    isEmailVerified: true,
    avatar: AVATARS.trainer2,
    headline: 'Staff Data Scientist & Cloud Architect',
    bio: 'Former ML lead specializing in Python analytics, cloud infrastructure, and production machine learning.',
    location: 'London, UK',
    trainerApplication: {
      status: 'approved',
      expertise: 'Data Science, AWS Cloud, Machine Learning',
      experienceYears: 10,
    },
  });

  const trainer3 = await User.create({
    name: 'Priya Nair',
    email: 'priya@learnforge.edu',
    password: 'Password123',
    role: 'trainer',
    status: 'active',
    isEmailVerified: true,
    avatar: AVATARS.trainer3,
    headline: 'Lead Product Designer & UX Strategist',
    bio: 'Design systems architect helping teams craft accessible, high-converting SaaS interfaces.',
    location: 'Hyderabad, India',
    trainerApplication: {
      status: 'approved',
      expertise: 'UI/UX Design, Design Systems, Product Strategy',
      experienceYears: 9,
    },
  });

  const student1 = await User.create({
    name: 'Rohan Kulkarni',
    email: 'student@learnforge.edu',
    password: 'Password123',
    role: 'student',
    status: 'active',
    isEmailVerified: true,
    avatar: AVATARS.student1,
    headline: 'Computer Science Undergraduate',
    bio: 'Passionate about full-stack engineering and cloud-native applications.',
    location: 'Pune, India',
  });

  const student2 = await User.create({
    name: 'Sophia Chen',
    email: 'sophia@learnforge.edu',
    password: 'Password123',
    role: 'student',
    status: 'active',
    isEmailVerified: true,
    avatar: AVATARS.student2,
    headline: 'Aspiring Product Designer & Frontend Developer',
    bio: 'Transitioning from graphic design into product engineering.',
    location: 'Toronto, Canada',
    trainerApplication: {
      status: 'pending',
      expertise: 'Visual Design & CSS Architecture',
      experienceYears: 4,
      portfolioUrl: 'https://sophiachen.design',
      appliedAt: new Date(),
    },
  });

  // 2. Categories
  const categories = await Category.insertMany([
    {
      name: 'Web Development',
      slug: 'web-development',
      description: 'Modern frontend, backend, and full-stack web engineering.',
      icon: 'Code2',
    },
    {
      name: 'Data Science & AI',
      slug: 'data-science-ai',
      description: 'Python analytics, machine learning, and data visualization.',
      icon: 'BarChart3',
    },
    {
      name: 'UI/UX Design',
      slug: 'ui-ux-design',
      description: 'User research, wireframing, Figma, and scalable design systems.',
      icon: 'Palette',
    },
    {
      name: 'Cloud & DevOps',
      slug: 'cloud-devops',
      description: 'Docker, Kubernetes, CI/CD pipelines, and cloud architecture.',
      icon: 'Cloud',
    },
    {
      name: 'Cybersecurity',
      slug: 'cybersecurity',
      description: 'Application security, ethical hacking, and zero-trust networks.',
      icon: 'ShieldCheck',
    },
    {
      name: 'Product Management',
      slug: 'product-management',
      description: 'Roadmapping, agile delivery, metrics, and go-to-market strategy.',
      icon: 'Briefcase',
    },
  ]);

  const catMap = Object.fromEntries(categories.map((c) => [c.slug, c._id]));

  // 3. Courses (6 published + 1 pending for admin approval demo)
  const mernCourse = await Course.create({
    title: 'Full-Stack MERN Engineering: Production Architecture',
    slug: 'full-stack-mern-engineering-production-architecture',
    shortDescription:
      'Master MongoDB, Express, React, and Node.js by building secure, scalable SaaS applications from scratch.',
    description:
      'This comprehensive engineering track takes you from foundational REST API design to real-time WebSockets, JWT security, role-based access control, and production cloud deployment. Every module pairs hands-on architecture walkthroughs with practical quizzes and capstone assignments.',
    category: catMap['web-development'],
    trainer: trainer1._id,
    thumbnail: COURSE_THUMBNAILS.mern,
    level: 'Intermediate',
    language: 'English',
    price: 0,
    duration: 185,
    learningObjectives: [
      'Architect clean, modular Express.js REST APIs with Mongoose schemas and indexes',
      'Implement secure JWT authentication with HTTP-only refresh cookies and RBAC',
      'Build responsive, accessible React dashboards with Tailwind CSS and Recharts',
      'Deploy full-stack applications with CI/CD, MongoDB Atlas, and environment security',
    ],
    prerequisites: [
      'Basic familiarity with JavaScript (ES6+)',
      'Understanding of HTML and CSS fundamentals',
    ],
    requirements: [
      'Node.js 18+ installed locally',
      'Code editor such as VS Code',
    ],
    tags: ['MERN', 'React', 'Node.js', 'MongoDB', 'Full-Stack'],
    status: 'published',
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 45 * 86400000),
    publishedAt: new Date(Date.now() - 44 * 86400000),
    averageRating: 4.9,
    reviewCount: 2,
    enrollmentCount: 2,
    totalLessons: 4,
    isFeatured: true,
  });

  const uiuxCourse = await Course.create({
    title: 'Design Systems & Modern SaaS UI/UX Mastery',
    slug: 'design-systems-modern-saas-ui-ux-mastery',
    shortDescription:
      'Craft accessible, responsive enterprise interfaces using component tokens, typography scales, and UX heuristics.',
    description:
      'Learn how top product teams design clean, trustworthy SaaS interfaces. Covers information architecture, WCAG accessibility standards, responsive grids, micro-interactions, and seamless designer-to-developer handoff.',
    category: catMap['ui-ux-design'],
    trainer: trainer3._id,
    thumbnail: COURSE_THUMBNAILS.uiux,
    level: 'Beginner',
    language: 'English',
    price: 1999,
    duration: 140,
    learningObjectives: [
      'Build scalable color, spacing, and typography design token systems',
      'Design responsive dashboards that adapt cleanly from 320px to 1440px',
      'Conduct structured usability testing and synthesize actionable insights',
    ],
    prerequisites: ['No prior design experience required'],
    requirements: ['Free Figma account and modern web browser'],
    tags: ['UI/UX', 'Figma', 'Design Systems', 'SaaS'],
    status: 'published',
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 35 * 86400000),
    publishedAt: new Date(Date.now() - 34 * 86400000),
    averageRating: 4.8,
    reviewCount: 1,
    enrollmentCount: 1,
    totalLessons: 3,
    isFeatured: true,
  });

  const dataCourse = await Course.create({
    title: 'Applied Data Science & Machine Learning with Python',
    slug: 'applied-data-science-machine-learning-python',
    shortDescription:
      'Analyze real-world datasets, engineer predictive features, and train production ML models with Scikit-Learn.',
    description:
      'Bridge the gap between statistical theory and business impact. Work through end-to-end exploratory data analysis, supervised and unsupervised modeling, cross-validation, and model deployment workflows.',
    category: catMap['data-science-ai'],
    trainer: trainer2._id,
    thumbnail: COURSE_THUMBNAILS.dataScience,
    level: 'Intermediate',
    language: 'English',
    price: 2499,
    duration: 210,
    learningObjectives: [
      'Clean, transform, and visualize complex tabular datasets using Pandas',
      'Train and evaluate regression, classification, and ensemble models',
      'Avoid data leakage and optimize hyperparameters systematically',
    ],
    prerequisites: ['Basic Python syntax and high-school algebra'],
    requirements: ['Python 3.10+ or Jupyter Notebook'],
    tags: ['Python', 'Machine Learning', 'Data Science', 'Analytics'],
    status: 'published',
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 28 * 86400000),
    publishedAt: new Date(Date.now() - 27 * 86400000),
    averageRating: 4.9,
    reviewCount: 1,
    enrollmentCount: 1,
    totalLessons: 3,
    isFeatured: true,
  });

  const cloudCourse = await Course.create({
    title: 'Cloud Infrastructure & DevOps Automation Bootcamp',
    slug: 'cloud-infrastructure-devops-automation-bootcamp',
    shortDescription:
      'Containerize microservices with Docker, orchestrate workloads, and automate zero-downtime CI/CD releases.',
    description:
      'Hands-on infrastructure engineering covering Linux fundamentals, multi-stage Docker builds, GitHub Actions pipelines, observability, and cloud security best practices.',
    category: catMap['cloud-devops'],
    trainer: trainer2._id,
    thumbnail: COURSE_THUMBNAILS.cloud,
    level: 'Advanced',
    language: 'English',
    price: 0,
    duration: 165,
    learningObjectives: [
      'Write hardened, production-ready Dockerfiles and Compose stacks',
      'Build automated test and deployment pipelines with GitHub Actions',
      'Monitor application latency, logs, and uptime alerts',
    ],
    prerequisites: ['Comfort with command-line interfaces and Git'],
    requirements: ['Docker Desktop or Linux VM'],
    tags: ['DevOps', 'Docker', 'CI/CD', 'Cloud'],
    status: 'published',
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 20 * 86400000),
    publishedAt: new Date(Date.now() - 19 * 86400000),
    averageRating: 4.7,
    reviewCount: 0,
    enrollmentCount: 0,
    totalLessons: 2,
    isFeatured: true,
  });

  const cyberCourse = await Course.create({
    title: 'Web Application Security & OWASP Top 10 Defense',
    slug: 'web-application-security-owasp-top-10-defense',
    shortDescription:
      'Identify and remediate injection attacks, broken access control, XSS, CSRF, and authentication flaws.',
    description:
      'Designed for full-stack developers and security engineers. Learn offensive concepts strictly for defensive hardening: secure session design, input validation, rate limiting, security headers, and cryptographic verification.',
    category: catMap['cybersecurity'],
    trainer: trainer1._id,
    thumbnail: COURSE_THUMBNAILS.cyber,
    level: 'Intermediate',
    language: 'English',
    price: 1499,
    duration: 120,
    learningObjectives: [
      'Audit REST APIs for broken object-level authorization and injection flaws',
      'Configure Helmet, CORS, CSP, and secure cookies properly',
      'Design tamper-proof payment and webhook signature verification',
    ],
    prerequisites: ['Experience building HTTP APIs'],
    requirements: ['Modern browser and REST client'],
    tags: ['Security', 'OWASP', 'AppSec', 'Node.js'],
    status: 'published',
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 15 * 86400000),
    publishedAt: new Date(Date.now() - 14 * 86400000),
    averageRating: 4.8,
    reviewCount: 0,
    enrollmentCount: 0,
    totalLessons: 2,
    isFeatured: false,
  });

  const productCourse = await Course.create({
    title: 'Strategic Product Management for Tech Leaders',
    slug: 'strategic-product-management-tech-leaders',
    shortDescription:
      'Master product discovery, north-star metrics, PRD authoring, and cross-functional roadmap execution.',
    description:
      'Learn practical frameworks used by high-growth SaaS product teams to prioritize features, validate hypotheses quickly, and align engineering, design, and business stakeholders.',
    category: catMap['product-management'],
    trainer: trainer3._id,
    thumbnail: COURSE_THUMBNAILS.product,
    level: 'All Levels',
    language: 'English',
    price: 0,
    duration: 95,
    learningObjectives: [
      'Write clear product requirement documents and measurable acceptance criteria',
      'Define activation, retention, and cohort analytics funnels',
      'Prioritize roadmaps using RICE and opportunity solution trees',
    ],
    prerequisites: ['Interest in building software products'],
    requirements: ['None'],
    tags: ['Product Management', 'Agile', 'Strategy', 'SaaS'],
    status: 'published',
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 10 * 86400000),
    publishedAt: new Date(Date.now() - 9 * 86400000),
    averageRating: 4.6,
    reviewCount: 0,
    enrollmentCount: 0,
    totalLessons: 2,
    isFeatured: false,
  });

  // Pending course awaiting admin approval
  const pendingCourse = await Course.create({
    title: 'Distributed Systems & Real-Time Event Streaming',
    slug: 'distributed-systems-real-time-event-streaming',
    shortDescription:
      'Build fault-tolerant event-driven backends with WebSockets, message queues, and idempotent consumers.',
    description:
      'An advanced engineering course exploring event-driven architecture, backpressure handling, horizontal scaling with Redis adapters, and distributed tracing.',
    category: catMap['cloud-devops'],
    trainer: trainer1._id,
    thumbnail: COURSE_THUMBNAILS.pendingCourse,
    level: 'Advanced',
    language: 'English',
    price: 2999,
    duration: 150,
    learningObjectives: [
      'Design idempotent message consumers and dead-letter queues',
      'Scale Socket.IO clusters across multiple Node.js instances',
    ],
    prerequisites: ['Strong backend Node.js experience'],
    requirements: ['Node.js and Docker'],
    tags: ['Distributed Systems', 'WebSockets', 'Architecture'],
    status: 'pending',
    totalLessons: 2,
  });

  // 4. Sections & Lessons for MERN Course
  const mernSec1 = await Section.create({
    course: mernCourse._id,
    title: 'Section 1: Backend Foundations & Data Modeling',
    description: 'Designing clean Express architectures and Mongoose schemas.',
    order: 0,
  });
  const mernSec2 = await Section.create({
    course: mernCourse._id,
    title: 'Section 2: Authentication, RBAC & Frontend Integration',
    description: 'JWT security, role middleware, and React state management.',
    order: 1,
  });

  const mernLessons = await Lesson.insertMany([
    {
      course: mernCourse._id,
      section: mernSec1._id,
      title: 'Project Architecture & Modular Express Setup',
      description:
        'Learn how to structure controllers, services, models, and middleware for long-term maintainability.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[0],
      content:
        'In this lesson we separate route definitions from business logic using thin controllers and dedicated service modules. We also configure Helmet, CORS, and centralized error handling.',
      resources: [
        {
          title: 'MERN Architecture Blueprint (Guide)',
          url: 'https://expressjs.com/en/advanced/best-practice-security.html',
          fileType: 'link',
        },
      ],
      duration: 45,
      order: 0,
      isPreview: true,
    },
    {
      course: mernCourse._id,
      section: mernSec1._id,
      title: 'MongoDB Schema Design, Indexing & Compound Uniqueness',
      description:
        'Use ObjectId references, compound unique indexes, and aggregation pipelines efficiently.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[1],
      content:
        'Avoiding data duplication while maintaining fast queries requires thoughtful indexing. We walk through compound unique indexes for enrollments and reviews.',
      duration: 50,
      order: 1,
      isPreview: false,
    },
    {
      course: mernCourse._id,
      section: mernSec2._id,
      title: 'JWT Access Tokens, HTTP-Only Refresh Cookies & RBAC',
      description:
        'Implement defense-in-depth authentication and role authorization middleware.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[2],
      content:
        'Short-lived access tokens paired with HTTP-only refresh cookies minimize XSS impact while keeping user sessions seamless.',
      duration: 45,
      order: 0,
      isPreview: false,
    },
    {
      course: mernCourse._id,
      section: mernSec2._id,
      title: 'Production Checklist & Security Hardening Notes',
      description:
        'Complete reference checklist covering validation, rate limiting, and deployment.',
      type: 'text',
      content:
        '### Production Launch Checklist\n\n1. **Environment Isolation**: Never commit `.env` files. Rotate JWT secrets before go-live.\n2. **Input Validation**: Validate every request payload using Zod schemas before touching MongoDB.\n3. **Least Privilege**: Enforce ownership checks in every trainer/student endpoint.\n4. **Observability**: Monitor slow queries, error rates, and health endpoints continuously.',
      duration: 45,
      order: 1,
      isPreview: false,
    },
  ]);

  // Sections & Lessons for other courses
  const addCourseContent = async (course, sectionTitle, lessonItems) => {
    const sec = await Section.create({
      course: course._id,
      title: sectionTitle,
      order: 0,
    });
    const createdLessons = await Lesson.insertMany(
      lessonItems.map((item, idx) => ({
        course: course._id,
        section: sec._id,
        order: idx,
        ...item,
      }))
    );
    return { sec, createdLessons };
  };

  const { createdLessons: uiuxLessons } = await addCourseContent(
    uiuxCourse,
    'Module 1: Foundations of SaaS Design Systems',
    [
      {
        title: 'Visual Hierarchy, Spacing & Typography Scales',
        description: 'Establish a disciplined 8pt spacing system and clear type scale.',
        type: 'video',
        videoUrl: SAMPLE_VIDEOS[3],
        duration: 45,
        isPreview: true,
      },
      {
        title: 'Accessible Color Palettes & Contrast Ratios',
        description: 'Design neutral surfaces and semantic status badges meeting WCAG AA.',
        type: 'video',
        videoUrl: SAMPLE_VIDEOS[0],
        duration: 50,
      },
      {
        title: 'Responsive Dashboard Patterns (320px to 1440px)',
        description: 'Collapsible drawers, fluid grids, and mobile-first data tables.',
        type: 'text',
        content:
          '### Responsive Layout Principles\n\n- Prioritize single-column clarity on mobile screens.\n- Use slide-over drawers for navigation sidebars below `lg` breakpoints.\n- Wrap wide tables in horizontal scroll containers or stack rows into cards.',
        duration: 45,
      },
    ]
  );

  const { createdLessons: dataLessons } = await addCourseContent(
    dataCourse,
    'Module 1: End-to-End Predictive Modeling',
    [
      {
        title: 'Exploratory Data Analysis with Pandas',
        description: 'Detect anomalies, handle missingness, and summarize distributions.',
        type: 'video',
        videoUrl: SAMPLE_VIDEOS[1],
        duration: 70,
        isPreview: true,
      },
      {
        title: 'Feature Engineering & Validation Pipelines',
        description: 'Prevent data leakage with Scikit-Learn Pipelines and K-Fold CV.',
        type: 'video',
        videoUrl: SAMPLE_VIDEOS[2],
        duration: 70,
      },
      {
        title: 'Evaluating Classification Metrics in Production',
        description: 'Precision, recall, ROC-AUC, and calibration curves explained.',
        type: 'text',
        content:
          '### Choosing the Right Metric\n\nAccuracy alone misleads on imbalanced datasets. Always inspect Precision-Recall curves and business cost matrices before promoting a model.',
        duration: 70,
      },
    ]
  );

  await addCourseContent(cloudCourse, 'Module 1: Containerization & CI/CD', [
    {
      title: 'Multi-Stage Dockerfiles for Node.js & React',
      description: 'Shrink production container images and run as non-root users.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[0],
      duration: 85,
      isPreview: true,
    },
    {
      title: 'Automated GitHub Actions Deployment Pipelines',
      description: 'Run tests, lint checks, and zero-downtime deploys automatically.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[3],
      duration: 80,
    },
  ]);

  await addCourseContent(cyberCourse, 'Module 1: Securing Modern Web APIs', [
    {
      title: 'Broken Access Control & BOLA Prevention',
      description: 'Verify ownership on every object lookup and state mutation.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[2],
      duration: 60,
      isPreview: true,
    },
    {
      title: 'Injection Defense, Rate Limiting & Cryptographic HMAC',
      description: 'Sanitize inputs and validate payment/webhook signatures.',
      type: 'text',
      content:
        '### Defense in Depth\n\nCombine schema validation (Zod), operator sanitization, Helmet HTTP headers, and per-route rate limits to protect sensitive endpoints.',
      duration: 60,
    },
  ]);

  await addCourseContent(productCourse, 'Module 1: Product Discovery & Execution', [
    {
      title: 'Customer Interviews & Opportunity Mapping',
      description: 'Uncover high-leverage user pain points before writing code.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[1],
      duration: 50,
      isPreview: true,
    },
    {
      title: 'Writing Crisp PRDs & Measuring Launch Impact',
      description: 'Align teams around clear outcomes and north-star metrics.',
      type: 'text',
      content:
        '### Great PRDs\n\nA great PRD defines the problem, target persona, non-goals, user flows, and measurable success metrics in under three pages.',
      duration: 45,
    },
  ]);

  await addCourseContent(pendingCourse, 'Module 1: Event Streaming Fundamentals', [
    {
      title: 'Idempotent Consumers & Retry Strategies',
      description: 'Handle duplicate events safely with deduplication keys.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[0],
      duration: 75,
      isPreview: true,
    },
    {
      title: 'Horizontal WebSocket Scaling with Redis Adapter',
      description: 'Broadcast real-time notifications reliably across server replicas.',
      type: 'video',
      videoUrl: SAMPLE_VIDEOS[2],
      duration: 75,
    },
  ]);

  // 5. Quizzes
  const mernQuiz = await Quiz.create({
    course: mernCourse._id,
    section: mernSec2._id,
    trainer: trainer1._id,
    title: 'MERN Architecture & Security Assessment',
    description:
      'Test your mastery of RESTful design, MongoDB indexing, JWT refresh security, and React best practices.',
    timeLimit: 10,
    passingPercentage: 60,
    maxAttempts: 3,
    showCorrectAnswers: true,
    isRequired: true,
    isPublished: true,
    questions: [
      {
        questionText:
          'Why should JWT refresh tokens be stored in HTTP-only cookies rather than localStorage?',
        type: 'mcq',
        options: [
          'HTTP-only cookies cannot be read by client-side JavaScript, reducing XSS token theft risk',
          'localStorage cannot store strings longer than 100 characters',
          'HTTP-only cookies automatically encrypt database queries',
          'Browsers do not support localStorage in HTTPS mode',
        ],
        correctAnswers: [0],
        marks: 2,
        explanation:
          'HTTP-only cookies are inaccessible to document.cookie, protecting refresh tokens from XSS scripts.',
      },
      {
        questionText:
          'True or False: Quiz scores calculated on the frontend should be trusted and saved directly to MongoDB.',
        type: 'true_false',
        options: ['True', 'False'],
        correctAnswers: [1],
        marks: 2,
        explanation:
          'Never trust client-submitted scores. Grading must always happen on the backend.',
      },
      {
        questionText:
          'Which of the following practices help prevent duplicate enrollments and unauthorized data access? (Select all that apply)',
        type: 'multi_select',
        options: [
          'Adding a unique compound index on { student, course } in MongoDB',
          'Checking enrollment and ownership in backend middleware/controllers',
          'Exposing password hashes in user API responses',
          'Validating request payloads with Zod schemas',
        ],
        correctAnswers: [0, 1, 3],
        marks: 3,
        explanation:
          'Compound unique indexes, server-side authorization checks, and input validation protect integrity and security.',
      },
    ],
  });

  await Quiz.create({
    course: uiuxCourse._id,
    trainer: trainer3._id,
    title: 'Design Systems & Accessibility Check',
    description: 'Evaluate your knowledge of spacing scales, color contrast, and responsive layouts.',
    timeLimit: 10,
    passingPercentage: 60,
    maxAttempts: 3,
    showCorrectAnswers: true,
    isRequired: true,
    isPublished: true,
    questions: [
      {
        questionText: 'What is the minimum WCAG AA contrast ratio for normal body text?',
        type: 'mcq',
        options: ['2.5:1', '3.0:1', '4.5:1', '7.0:1'],
        correctAnswers: [2],
        marks: 2,
        explanation: 'WCAG 2.1 AA requires at least 4.5:1 contrast for normal body text.',
      },
      {
        questionText: 'True or False: Responsive web apps should avoid horizontal scrolling at 375px width.',
        type: 'true_false',
        options: ['True', 'False'],
        correctAnswers: [0],
        marks: 2,
        explanation: 'Preventing horizontal overflow ensures clean usability on mobile screens.',
      },
    ],
  });

  // 6. Assignments
  const mernAssignment = await Assignment.create({
    course: mernCourse._id,
    trainer: trainer1._id,
    title: 'Design a Role-Based REST API Specification',
    description:
      'Document endpoints, status codes, Mongoose schema relationships, and authorization rules for a multi-role LMS module.',
    instructions:
      'Include at least 3 Mongoose models, explain your index choices, and describe how you prevent unauthorized role escalation.',
    deadline: new Date(Date.now() + 14 * 86400000),
    maxMarks: 100,
    isPublished: true,
  });

  await Assignment.create({
    course: uiuxCourse._id,
    trainer: trainer3._id,
    title: 'Audit a SaaS Dashboard for Mobile Responsiveness',
    description:
      'Identify 5 layout or accessibility improvements across 375px, 768px, and 1440px breakpoints.',
    instructions: 'Provide clear before/after recommendations and contrast checks.',
    deadline: new Date(Date.now() + 10 * 86400000),
    maxMarks: 50,
    isPublished: true,
  });

  // 7. Enrollments, Progress, Payments, Quiz Attempts, Submissions, Reviews, Certificate
  // Student 1 enrolled in MERN (50% progress) and Data Science (paid)
  await Enrollment.create({
    student: student1._id,
    course: mernCourse._id,
    status: 'active',
    progress: 50,
    completedLessonsCount: 2,
    totalLessonsCount: 4,
    lastAccessedLesson: mernLessons[1]._id,
    enrolledAt: new Date(Date.now() - 12 * 86400000),
  });

  await LessonProgress.insertMany([
    {
      student: student1._id,
      course: mernCourse._id,
      lesson: mernLessons[0]._id,
      isCompleted: true,
      completedAt: new Date(Date.now() - 10 * 86400000),
      watchedSeconds: 2700,
    },
    {
      student: student1._id,
      course: mernCourse._id,
      lesson: mernLessons[1]._id,
      isCompleted: true,
      completedAt: new Date(Date.now() - 7 * 86400000),
      watchedSeconds: 3000,
    },
  ]);

  const payment1 = await Payment.create({
    student: student1._id,
    course: dataCourse._id,
    trainer: trainer2._id,
    amount: dataCourse.price,
    currency: 'INR',
    gateway: 'razorpay',
    razorpayOrderId: 'order_seed_data_001',
    razorpayPaymentId: 'pay_seed_data_001',
    razorpaySignature: 'verified_seed_sig_001',
    status: 'paid',
    paidAt: new Date(Date.now() - 8 * 86400000),
  });

  await Enrollment.create({
    student: student1._id,
    course: dataCourse._id,
    status: 'active',
    progress: 33,
    completedLessonsCount: 1,
    totalLessonsCount: 3,
    lastAccessedLesson: dataLessons[0]._id,
    payment: payment1._id,
    enrolledAt: new Date(Date.now() - 8 * 86400000),
  });

  await LessonProgress.create({
    student: student1._id,
    course: dataCourse._id,
    lesson: dataLessons[0]._id,
    isCompleted: true,
    completedAt: new Date(Date.now() - 6 * 86400000),
    watchedSeconds: 4200,
  });

  // Student 2 completed MERN course 100% + passed quiz + has verified certificate!
  await Enrollment.create({
    student: student2._id,
    course: mernCourse._id,
    status: 'completed',
    progress: 100,
    completedLessonsCount: 4,
    totalLessonsCount: 4,
    lastAccessedLesson: mernLessons[3]._id,
    enrolledAt: new Date(Date.now() - 25 * 86400000),
    completedAt: new Date(Date.now() - 3 * 86400000),
  });

  await LessonProgress.insertMany(
    mernLessons.map((lesson, idx) => ({
      student: student2._id,
      course: mernCourse._id,
      lesson: lesson._id,
      isCompleted: true,
      completedAt: new Date(Date.now() - (15 - idx * 3) * 86400000),
      watchedSeconds: lesson.duration * 60,
    }))
  );

  await QuizAttempt.create({
    quiz: mernQuiz._id,
    course: mernCourse._id,
    student: student2._id,
    attemptNumber: 1,
    answers: mernQuiz.questions.map((q) => ({
      questionId: q._id,
      selectedOptions: q.correctAnswers,
      isCorrect: true,
      marksAwarded: q.marks,
    })),
    score: 7,
    totalMarks: 7,
    percentage: 100,
    passed: true,
    submittedAt: new Date(Date.now() - 3 * 86400000),
    timeTakenSeconds: 245,
  });

  await AssignmentSubmission.create({
    assignment: mernAssignment._id,
    course: mernCourse._id,
    student: student2._id,
    submissionText:
      'Designed User, Course, and Enrollment collections with compound unique index { student: 1, course: 1 } and JWT role authorization middleware.',
    submittedAt: new Date(Date.now() - 5 * 86400000),
    isLate: false,
    status: 'evaluated',
    marks: 95,
    feedback: 'Excellent schema normalization and thorough RBAC analysis.',
    evaluatedBy: trainer1._id,
    evaluatedAt: new Date(Date.now() - 4 * 86400000),
  });

  await Certificate.create({
    certificateId: 'LF-2026-DEMO001',
    student: student2._id,
    course: mernCourse._id,
    trainer: trainer1._id,
    studentName: student2.name,
    courseTitle: mernCourse.title,
    trainerName: trainer1.name,
    completionDate: new Date(Date.now() - 3 * 86400000),
    platformName,
    status: 'approved',
    requestedAt: new Date(Date.now() - 3 * 86400000),
    approvedBy: admin._id,
    approvedAt: new Date(Date.now() - 2 * 86400000),
  });

  // Student 2 also paid for UI/UX course
  const payment2 = await Payment.create({
    student: student2._id,
    course: uiuxCourse._id,
    trainer: trainer3._id,
    amount: uiuxCourse.price,
    currency: 'INR',
    gateway: 'razorpay',
    razorpayOrderId: 'order_seed_uiux_002',
    razorpayPaymentId: 'pay_seed_uiux_002',
    razorpaySignature: 'verified_seed_sig_002',
    status: 'paid',
    paidAt: new Date(Date.now() - 5 * 86400000),
  });

  await Enrollment.create({
    student: student2._id,
    course: uiuxCourse._id,
    status: 'active',
    progress: 33,
    completedLessonsCount: 1,
    totalLessonsCount: 3,
    lastAccessedLesson: uiuxLessons[0]._id,
    payment: payment2._id,
    enrolledAt: new Date(Date.now() - 5 * 86400000),
  });

  // Reviews
  await Review.insertMany([
    {
      course: mernCourse._id,
      student: student1._id,
      rating: 5,
      title: 'Best production MERN architecture course',
      comment:
        'Every module focuses on real-world security, clean separation of concerns, and MongoDB best practices rather than toy demos.',
    },
    {
      course: mernCourse._id,
      student: student2._id,
      rating: 5,
      title: 'Clear explanations and practical assignments',
      comment:
        'The JWT refresh cookie walkthrough and certificate capstone helped me land my full-stack engineering internship.',
    },
    {
      course: uiuxCourse._id,
      student: student2._id,
      rating: 5,
      title: 'Transformed how I design dashboards',
      comment:
        'Loved the systematic approach to spacing tokens, WCAG contrast ratios, and responsive SaaS layouts.',
    },
    {
      course: dataCourse._id,
      student: student1._id,
      rating: 5,
      title: 'Practical, rigorous machine learning workflows',
      comment:
        'Finally understood how to structure validation pipelines without leakage. Highly recommended!',
    },
  ]);

  // Notifications
  await Notification.insertMany([
    {
      recipient: student1._id,
      type: 'enrollment',
      title: 'Welcome to LearnForge!',
      message:
        'You are enrolled in Full-Stack MERN Engineering. Continue where you left off to earn your certificate.',
      link: `/learn/${mernCourse._id}`,
    },
    {
      recipient: student1._id,
      type: 'assignment_created',
      title: 'Upcoming Assignment Due',
      message:
        'Remember to submit "Design a Role-Based REST API Specification" before the deadline.',
      link: '/student/assignments',
    },
    {
      recipient: trainer1._id,
      type: 'enrollment',
      title: 'New Course Review Received',
      message:
        'Rohan Kulkarni left a 5-star review on Full-Stack MERN Engineering.',
      link: '/trainer/reviews',
    },
    {
      recipient: admin._id,
      type: 'system',
      title: 'Course Pending Approval',
      message:
        '"Distributed Systems & Real-Time Event Streaming" is awaiting your review.',
      link: '/admin/approvals',
    },
  ]);

  // Wishlist for student1
  student1.wishlist = [uiuxCourse._id, cyberCourse._id];
  await student1.save({ validateBeforeSave: false });

  console.log('[Seed] LearnForge sample data seeded successfully!');
  console.log('  Admin:   admin@learnforge.edu / Password123');
  console.log('  Trainer: trainer@learnforge.edu / Password123');
  console.log('  Student: student@learnforge.edu / Password123');
};

const seedIfEmpty = async () => {
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    await seedDatabase();
  }
};

if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
  (async () => {
    try {
      await connectDB();
      const existing = await User.countDocuments();
      if (existing > 0 && !process.argv.includes('--force')) {
        console.log('[Seed] Database already contains data. Pass --force to re-seed.');
      } else {
        if (process.argv.includes('--force')) {
          await Promise.all([
            User.deleteMany({}),
            Category.deleteMany({}),
            Course.deleteMany({}),
            Section.deleteMany({}),
            Lesson.deleteMany({}),
            Enrollment.deleteMany({}),
            LessonProgress.deleteMany({}),
            Quiz.deleteMany({}),
            QuizAttempt.deleteMany({}),
            Assignment.deleteMany({}),
            AssignmentSubmission.deleteMany({}),
            Review.deleteMany({}),
            Certificate.deleteMany({}),
            Notification.deleteMany({}),
            Payment.deleteMany({}),
            PlatformSetting.deleteMany({}),
          ]);
        }
        await seedDatabase();
      }
    } catch (err) {
      console.error('[Seed Error]', err);
      process.exitCode = 1;
    } finally {
      await disconnectDB();
    }
  })();
}

module.exports = { seedDatabase, seedIfEmpty };

