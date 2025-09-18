const express = require('express');
const { param, validationResult } = require('express-validator');
const Url = require('../models/Url');

const router = express.Router();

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

router.get('/:shortId', validateShortId, async (req, res) => {
  try {
    const { shortId } = req.params;
    const { timeframe } = req.query;

    const url = await Url.findOne({ shortId });
    if (!url) {
      return res.status(404).json({
        error: 'Short URL not found'
      });
    }

    let filteredClicks = url.clicks;
    if (timeframe) {
      const now = new Date();
      let startDate;

      switch (timeframe) {
        case '24h':
          startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
          break;
        case '7d':
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case '30d':
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          break;
        default:
          startDate = null;
      }

      if (startDate) {
        filteredClicks = url.clicks.filter(click => click.timestamp >= startDate);
      }
    }

    const analytics = {
      shortId: url.shortId,
      originalUrl: url.originalUrl,
      totalClicks: url.clickCount,
      timeframeClicks: filteredClicks.length,
      lastAccessed: url.lastAccessed,
      createdAt: url.createdAt,
      topReferrers: url.topReferrers,
      clicksByDay: getClicksByDay(filteredClicks),
      clicksByHour: getClicksByHour(filteredClicks),
      topUserAgents: getTopUserAgents(filteredClicks),
      topCountries: getTopCountries(filteredClicks),
      clickTimeline: getClickTimeline(filteredClicks, 50)
    };

    res.json({
      success: true,
      analytics
    });

  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({
      error: 'Analytics failed',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Server error'
    });
  }
});

router.get('/:shortId/summary', validateShortId, async (req, res) => {
  try {
    const { shortId } = req.params;

    const url = await Url.findOne({ shortId });
    if (!url) {
      return res.status(404).json({
        error: 'Short URL not found'
      });
    }

    const summary = url.getAnalytics();

    res.json({
      success: true,
      summary
    });

  } catch (error) {
    console.error('Summary error:', error);
    res.status(500).json({
      error: 'Summary failed',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Server error'
    });
  }
});

function getClicksByDay(clicks) {
  const dayCounts = {};
  clicks.forEach(click => {
    const day = click.timestamp.toISOString().split('T')[0];
    dayCounts[day] = (dayCounts[day] || 0) + 1;
  });
  
  return Object.entries(dayCounts)
    .map(([day, count]) => ({ day, count }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

function getClicksByHour(clicks) {
  const hourCounts = {};
  clicks.forEach(click => {
    const hour = click.timestamp.getHours();
    hourCounts[hour] = (hourCounts[hour] || 0) + 1;
  });
  
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    count: hourCounts[hour] || 0
  }));
}

function getTopUserAgents(clicks, limit = 10) {
  const uaCounts = {};
  clicks.forEach(click => {
    const ua = click.userAgent || 'Unknown';
    uaCounts[ua] = (uaCounts[ua] || 0) + 1;
  });
  
  return Object.entries(uaCounts)
    .map(([userAgent, count]) => ({ userAgent, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

function getTopCountries(clicks, limit = 10) {
  const countryCounts = {};
  clicks.forEach(click => {
    const country = click.country || 'Unknown';
    countryCounts[country] = (countryCounts[country] || 0) + 1;
  });
  
  return Object.entries(countryCounts)
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

function getClickTimeline(clicks, limit = 50) {
  return clicks
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, limit)
    .map(click => ({
      timestamp: click.timestamp,
      ipAddress: click.ipAddress,
      userAgent: click.userAgent,
      referrer: click.referrer,
      country: click.country
    }));
}

module.exports = router;
