const express = require('express');
const authController = require('../controllers/authController');

const router = express.Router();

router.get('/', authController.getHome);
router.get('/login', authController.getLogin);
router.post('/login', authController.postLogin);
router.post('/logout', authController.postLogout);
router.get('/logout', authController.postLogout);

module.exports = router;
