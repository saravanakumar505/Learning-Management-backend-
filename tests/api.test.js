process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const crypto = require('crypto');

const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedDatabase } = require('../src/seed/seedData');
const { getRazorpaySecret } = require('../src/config/razorpay');

describe('LearnForge LMS End-to-End Backend API Tests', () => {
  let adminToken;
  let trainerToken;
  let studentToken;
  let student2Token;
  let categoryId;
  let createdCourseId;
  let createdSectionId;
  let lesson1Id;
  let lesson2Id;
  let createdQuizId;
  let quizQuestions;
  let createdAssignmentId;
  let submissionId;
  let issuedCertificateId;

  before(async () => {
    await connectDB();
    await seedDatabase();

    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@learnforge.edu', password: 'Password123' });
    assert.equal(adminRes.status, 200);
    adminToken = adminRes.body.data.accessToken;

    const trainerRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'trainer@learnforge.edu', password: 'Password123' });
    assert.equal(trainerRes.status, 200);
    trainerToken = trainerRes.body.data.accessToken;

    const studentRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@learnforge.edu', password: 'Password123' });
    assert.equal(studentRes.status, 200);
    studentToken = studentRes.body.data.accessToken;

    const s2Res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sophia@learnforge.edu', password: 'Password123' });
    assert.equal(s2Res.status, 200);
    student2Token = s2Res.body.data.accessToken;

    const catRes = await request(app).get('/api/categories');
    assert.equal(catRes.status, 200);
    assert.ok(catRes.body.data.length >= 6);
    categoryId = catRes.body.data[0]._id;
  });

  after(async () => {
    await disconnectDB();
  });

  it('registers a new student, verifies email, logs in, and never exposes password hash', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Alex Rivera',
      email: 'alex.rivera@example.com',
      password: 'Password123',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.body.data.user.password, undefined);
    assert.equal(regRes.body.data.user.role, 'student');
    assert.ok(regRes.body.data.verificationToken);

    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: regRes.body.data.verificationToken });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.data.verified, true);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${regRes.body.data.accessToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.isEmailVerified, true);
    assert.equal(meRes.body.data.password, undefined);
  });

  it('enforces RBAC: blocks students from admin & trainer routes', async () => {
    const adminAttempt = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(adminAttempt.status, 403);

    const trainerAttempt = await request(app)
      .get('/api/trainer/dashboard')
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(trainerAttempt.status, 403);

    const unauthAttempt = await request(app).get('/api/enrollments/my-courses');
    assert.equal(unauthAttempt.status, 401);
  });

  it('trainer creates course -> section -> 2 lessons -> submits -> admin rejects & approves -> trainer publishes', async () => {
    const courseRes = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'TypeScript Patterns for Enterprise Backends',
        shortDescription: 'Build strongly typed APIs and resilient domain layers with TypeScript.',
        description:
          'A deep practical course covering discriminated unions, generics, Zod schemas, and clean hexagonal backend architecture.',
        category: categoryId,
        level: 'Intermediate',
        language: 'English',
        price: 0,
        learningObjectives: ['Master generics', 'Build type-safe Express APIs'],
        tags: ['TypeScript', 'Backend'],
      });
    assert.equal(courseRes.status, 201);
    createdCourseId = courseRes.body.data._id;
    assert.equal(courseRes.body.data.status, 'draft');

    // Other trainer cannot edit this course
    const otherTrainerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'marcus@learnforge.edu', password: 'Password123' });
    const otherTrainerToken = otherTrainerLogin.body.data.accessToken;

    const hijackRes = await request(app)
      .put(`/api/courses/${createdCourseId}`)
      .set('Authorization', `Bearer ${otherTrainerToken}`)
      .send({ title: 'Hijacked Course Title' });
    assert.equal(hijackRes.status, 403);

    const secRes = await request(app)
      .post(`/api/sections/course/${createdCourseId}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ title: 'Module 1: Core Type Patterns' });
    assert.equal(secRes.status, 201);
    createdSectionId = secRes.body.data._id;

    const l1 = await request(app)
      .post(`/api/lessons/section/${createdSectionId}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'Lesson 1: Strict Compiler Settings',
        type: 'video',
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
        duration: 20,
      });
    assert.equal(l1.status, 201);
    lesson1Id = l1.body.data._id;

    const l2 = await request(app)
      .post(`/api/lessons/section/${createdSectionId}`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        title: 'Lesson 2: Runtime Validation',
        type: 'text',
        content: 'Use Zod at system boundaries.',
        duration: 25,
      });
    assert.equal(l2.status, 201);
    lesson2Id = l2.body.data._id;

    // Submit for approval
    const submitRes = await request(app)
      .post(`/api/courses/${createdCourseId}/submit-approval`)
      .set('Authorization', `Bearer ${trainerToken}`);
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.status, 'pending');

    // Admin rejects first with a reason
    const rejectRes = await request(app)
      .put(`/api/admin/courses/${createdCourseId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Please add a quiz before publication.' });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.data.status, 'rejected');
    assert.equal(rejectRes.body.data.rejectionReason, 'Please add a quiz before publication.');

    // Trainer adds quiz & resubmits
    const quizRes = await request(app)
      .post('/api/quizzes')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        course: createdCourseId,
        title: 'TypeScript Mastery Quiz',
        timeLimit: 10,
        passingPercentage: 50,
        maxAttempts: 2,
        showCorrectAnswers: true,
        isRequired: true,
        questions: [
          {
            questionText: 'Which utility type makes all properties optional?',
            type: 'mcq',
            options: ['Required<T>', 'Partial<T>', 'Readonly<T>'],
            correctAnswers: [1],
            marks: 2,
          },
          {
            questionText: 'True or False: TypeScript types exist at runtime by default.',
            type: 'true_false',
            options: ['True', 'False'],
            correctAnswers: [1],
            marks: 2,
          },
        ],
      });
    assert.equal(quizRes.status, 201);
    createdQuizId = quizRes.body.data._id;
    quizQuestions = quizRes.body.data.questions;

    // Trainer adds assignment
    const assignRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        course: createdCourseId,
        title: 'Type-Safe DTO Exercise',
        description: 'Build typed request and response schemas.',
        deadline: new Date(Date.now() + 7 * 86400000).toISOString(),
        maxMarks: 100,
      });
    assert.equal(assignRes.status, 201);
    createdAssignmentId = assignRes.body.data._id;

    // Resubmit -> Admin approves -> Trainer publishes
    await request(app)
      .post(`/api/courses/${createdCourseId}/submit-approval`)
      .set('Authorization', `Bearer ${trainerToken}`);

    const approveRes = await request(app)
      .put(`/api/admin/courses/${createdCourseId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ autoPublish: false });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');

    const pubRes = await request(app)
      .post(`/api/courses/${createdCourseId}/publish`)
      .set('Authorization', `Bearer ${trainerToken}`);
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.status, 'published');
  });

  it('blocks unenrolled student from lessons, quizzes, and reviews, then tests full enrollment -> progress -> quiz -> assignment -> certificate', async () => {
    // Unenrolled access denied
    const blockedLesson = await request(app)
      .get(`/api/lessons/${lesson1Id}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(blockedLesson.status, 403);

    const blockedReview = await request(app)
      .post(`/api/courses/${createdCourseId}/submit-review`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ rating: 5, comment: 'Great course!' });
    assert.equal(blockedReview.status, 403);

    // Enroll student
    const enrollRes = await request(app)
      .post(`/api/enrollments/${createdCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(enrollRes.status, 201);

    // Prevent duplicate enrollment
    const dupEnroll = await request(app)
      .post(`/api/enrollments/${createdCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(dupEnroll.status, 409);

    // Complete lesson 1 -> progress should be 50%
    const c1 = await request(app)
      .post(`/api/lessons/${lesson1Id}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(c1.status, 200);
    assert.equal(c1.body.data.enrollment.progress, 50);

    // Complete lesson 2 -> progress should be 100%
    const c2 = await request(app)
      .post(`/api/lessons/${lesson2Id}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(c2.status, 200);
    assert.equal(c2.body.data.enrollment.progress, 100);

    // Certificate should NOT be eligible until required quiz is passed
    const earlyCert = await request(app)
      .post(`/api/certificates/course/${createdCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(earlyCert.status, 400);

    // Fetch quiz as student -> verify correctAnswers is NOT exposed!
    const getQuizRes = await request(app)
      .get(`/api/quizzes/${createdQuizId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(getQuizRes.status, 200);
    assert.equal(getQuizRes.body.data.quiz.questions[0].correctAnswers, undefined);

    // Submit quiz answers (even if client tries passing fake score, server computes score)
    const submitQuizRes = await request(app)
      .post(`/api/quizzes/${createdQuizId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        score: 999, // ignored by server
        answers: [
          { questionId: quizQuestions[0]._id, selectedOptions: [1] },
          { questionId: quizQuestions[1]._id, selectedOptions: [1] },
        ],
      });
    assert.equal(submitQuizRes.status, 201);
    assert.equal(submitQuizRes.body.data.attempt.score, 4);
    assert.equal(submitQuizRes.body.data.attempt.percentage, 100);
    assert.equal(submitQuizRes.body.data.attempt.passed, true);
    assert.equal(submitQuizRes.body.data.certificateEligible, true);

    // Passing quiz must NOT auto-issue; student must request certificate
    const preRequestCerts = await request(app)
      .get('/api/certificates/my')
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(preRequestCerts.status, 200);
    assert.equal(
      preRequestCerts.body.data.find((c) => c.course._id === createdCourseId),
      undefined
    );

    // Student submits certificate request (pending admin confirmation)
    const reqCertRes = await request(app)
      .post(`/api/certificates/course/${createdCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(reqCertRes.status, 201);
    assert.equal(reqCertRes.body.data.status, 'pending');
    assert.equal(reqCertRes.body.data.certificateId, null);
    const certRecordId = reqCertRes.body.data._id;

    // Admin fetches pending certificate requests
    const adminCertsRes = await request(app)
      .get('/api/admin/certificates?status=pending')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminCertsRes.status, 200);
    const pendingCert = adminCertsRes.body.data.find((c) => c._id === certRecordId);
    assert.ok(pendingCert);
    const rawCertId = pendingCert.certificateId;

    // Before admin confirms, student CANNOT download PDF or publicly verify it
    const blockedDownload = await request(app)
      .get(`/api/certificates/${rawCertId}/download`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(blockedDownload.status, 403);

    const blockedVerify = await request(app).get(
      `/api/certificates/verify/${rawCertId}`
    );
    assert.equal(blockedVerify.status, 404);

    // Admin confirms/approves the certificate request
    const approveCertRes = await request(app)
      .put(`/api/admin/certificates/${certRecordId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(approveCertRes.status, 200);
    assert.equal(approveCertRes.body.data.status, 'approved');

    // Now student sees the confirmed certificate with certificateId & can download/view PDF
    const myCertsRes = await request(app)
      .get('/api/certificates/my')
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(myCertsRes.status, 200);
    const cert = myCertsRes.body.data.find(
      (c) => c.course._id === createdCourseId
    );
    assert.ok(cert);
    assert.equal(cert.status, 'approved');
    assert.ok(cert.certificateId);
    issuedCertificateId = cert.certificateId;

    const pdfRes = await request(app)
      .get(`/api/certificates/${issuedCertificateId}/download`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers['content-type'], /application\/pdf/);

    // Verify certificate publicly without exposing private email
    const verifyRes = await request(app).get(
      `/api/certificates/verify/${issuedCertificateId}`
    );
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.data.valid, true);
    assert.equal(verifyRes.body.data.email, undefined);

    // Submit assignment & trainer evaluates
    const subRes = await request(app)
      .post(`/api/assignments/${createdAssignmentId}/submit`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ submissionText: 'Completed all typed DTOs with Zod.' });
    assert.equal(subRes.status, 201);
    submissionId = subRes.body.data._id;

    const evalRes = await request(app)
      .put(`/api/assignments/${submissionId}/evaluate`)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ marks: 92, feedback: 'Clean implementation!' });
    assert.equal(evalRes.status, 200);
    assert.equal(evalRes.body.data.marks, 92);
    assert.equal(evalRes.body.data.status, 'evaluated');

    // Submit review & prevent duplicate review
    const revRes = await request(app)
      .post(`/api/courses/${createdCourseId}/submit-review`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ rating: 5, title: 'Super clear', comment: 'Loved the hands-on exercises!' });
    assert.equal(revRes.status, 201);

    const dupRev = await request(app)
      .post(`/api/courses/${createdCourseId}/submit-review`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ rating: 4, comment: 'Second review attempt' });
    assert.equal(dupRev.status, 409);
  });

  it('verifies paid course Razorpay HMAC signature and rejects tampered signatures', async () => {
    const coursesRes = await request(app).get('/api/courses?price=paid');
    const paidCourse = coursesRes.body.data.find(
      (c) => c.slug === 'web-application-security-owasp-top-10-defense'
    );
    assert.ok(paidCourse);

    // Direct free enrollment must fail with 402
    const directEnroll = await request(app)
      .post(`/api/enrollments/${paidCourse._id}`)
      .set('Authorization', `Bearer ${student2Token}`);
    assert.equal(directEnroll.status, 402);

    // Create payment order
    const orderRes = await request(app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ courseId: paidCourse._id });
    assert.equal(orderRes.status, 201);
    const { orderId } = orderRes.body.data;

    // Tampered signature must be rejected
    const badVerify = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${student2Token}`)
      .send({
        razorpay_order_id: orderId,
        razorpay_payment_id: 'pay_fake_123',
        razorpay_signature: 'invalid_signature',
      });
    assert.equal(badVerify.status, 400);

    // Valid signature succeeds and grants enrollment
    const orderRes2 = await request(app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ courseId: paidCourse._id });
    const orderId2 = orderRes2.body.data.orderId;
    const payId = 'pay_valid_987654';
    const validSig = crypto
      .createHmac('sha256', getRazorpaySecret())
      .update(`${orderId2}|${payId}`)
      .digest('hex');

    const okVerify = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${student2Token}`)
      .send({
        razorpay_order_id: orderId2,
        razorpay_payment_id: payId,
        razorpay_signature: validSig,
      });
    assert.equal(okVerify.status, 200);
    assert.ok(okVerify.body.data.enrollment);
  });

  it('returns real aggregated stats for student, trainer, and admin dashboards', async () => {
    const [sDash, tDash, aDash] = await Promise.all([
      request(app)
        .get('/api/student/dashboard')
        .set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get('/api/trainer/dashboard')
        .set('Authorization', `Bearer ${trainerToken}`),
      request(app)
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`),
    ]);

    assert.equal(sDash.status, 200);
    assert.ok(sDash.body.data.stats.totalEnrolled >= 3);
    assert.ok(sDash.body.data.stats.certificatesCount >= 1);

    assert.equal(tDash.status, 200);
    assert.ok(tDash.body.data.stats.totalCourses >= 3);

    assert.equal(aDash.status, 200);
    assert.ok(aDash.body.data.stats.totalUsers >= 7);
    assert.ok(aDash.body.data.stats.totalRevenue > 0);
  });
});

