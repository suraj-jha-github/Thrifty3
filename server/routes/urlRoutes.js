const express = require('express');
const { body, param, validationResult } = require('express-validator');
const Url = require('../models/Url');
const { DistributedIdGenerator } = require('../utils/idGenerator');

const router = express.Router();

const idGenerator = new DistributedIdGenerator(
  DistributedIdGenerator.getMachineId()
);

const validateUrl = [
  body('url')
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Please provide a valid URL with protocol (http/https)')
    .isLength({ max: 2048 })
    .withMessage('URL must be less than 2048 characters'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }
    next();
  }
];

const validateShortId = [
  param('shortId')
    .isLength({ min: 1, max: 10 })
    .withMessage('Short ID must be between 1 and 10 characters')
    .matches(/^[a-zA-Z0-9]+$/)
    .withMessage('Short ID must contain only alphanumeric characters'),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Invalid short ID format',
        details: errors.array()
      });
    }
    next();
  }
];

router.post('/shorten', validateUrl, async (req, res) => {
  try {
    const { url } = req.body;
    
    const existingUrl = await Url.findOne({ originalUrl: url });
    if (existingUrl) {
      return res.json({
        success: true,
        shortUrl: `${req.protocol}://${req.get('host')}/${existingUrl.shortId}`,
        originalUrl: existingUrl.originalUrl,
        clickCount: existingUrl.clickCount,
        createdAt: existingUrl.createdAt
      });
    }

    let shortId;
    let attempts = 0;
    const maxAttempts = 5;

    do {
      shortId = idGenerator.generateHashId(url);
      attempts++;
      
      if (attempts > maxAttempts) {
        shortId = idGenerator.generateSnowflakeId();
      }
    } while (await Url.findOne({ shortId }) && attempts < maxAttempts);

    const partitionKey = idGenerator.generatePartitionKey(shortId);

    const newUrl = new Url({
      shortId,
      originalUrl: url,
      partitionKey
    });

    await newUrl.save();

    res.status(201).json({
      success: true,
      shortUrl: `${req.protocol}://${req.get('host')}/${shortId}`,
      originalUrl: newUrl.originalUrl,
      clickCount: newUrl.clickCount,
      createdAt: newUrl.createdAt
    });

  } catch (error) {
    console.error('URL shortening error:', error);
    res.status(500).json({
      error: 'Failed to create short URL',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Server error'
    });
  }
});

router.get('/:shortId', validateShortId, async (req, res) => {
  try {
    const { shortId } = req.params;

    const url = await Url.findOne({ shortId });
    if (!url) {
      return res.status(404).json({
        error: 'Short URL not found'
      });
    }

    const clickData = {
      timestamp: new Date(),
      ipAddress: req.ip || req.connection.remoteAddress || req.socket.remoteAddress,
      userAgent: req.get('User-Agent') || 'Unknown',
      referrer: req.get('Referer') || null
    };

    url.addClick(clickData).catch(err => {
      console.error('Click tracking error:', err);
    });

    res.redirect(302, url.originalUrl);

  } catch (error) {
    console.error('Redirect error:', error);
    res.status(500).json({
      error: 'Redirect failed',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Server error'
    });
  }
});

router.get('/info/:shortId', validateShortId, async (req, res) => {
  try {
    const { shortId } = req.params;

    const url = await Url.findOne({ shortId });
    if (!url) {
      return res.status(404).json({
        error: 'Short URL not found'
      });
    }

    res.json({
      success: true,
      shortUrl: `${req.protocol}://${req.get('host')}/${url.shortId}`,
      originalUrl: url.originalUrl,
      clickCount: url.clickCount,
      lastAccessed: url.lastAccessed,
      createdAt: url.createdAt
    });

  } catch (error) {
    console.error('URL info error:', error);
    res.status(500).json({
      error: 'Failed to get URL info',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Server error'
    });
  }
});

router.delete('/:shortId', validateShortId, async (req, res) => {
  try {
    const { shortId } = req.params;

    const url = await Url.findOneAndDelete({ shortId });
    if (!url) {
      return res.status(404).json({
        error: 'Short URL not found'
      });
    }

    res.json({
      success: true,
      message: 'URL deleted'
    });

  } catch (error) {
    console.error('Delete error:', error);
    res.status(500).json({
      error: 'Delete failed',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Server error'
    });
  }
});

module.exports = router;
