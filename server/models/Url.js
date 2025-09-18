const mongoose = require('mongoose');

const clickSchema = new mongoose.Schema({
  timestamp: {
    type: Date,
    default: Date.now
  },
  ipAddress: {
    type: String,
    required: true
  },
  userAgent: {
    type: String,
    required: true
  },
  referrer: {
    type: String,
    default: null
  },
  country: {
    type: String,
    default: null
  },
  city: {
    type: String,
    default: null
  }
});

const urlSchema = new mongoose.Schema({
  shortId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  originalUrl: {
    type: String,
    required: true,
    index: true
  },
  clickCount: {
    type: Number,
    default: 0
  },
  lastAccessed: {
    type: Date,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  clicks: [clickSchema],
  partitionKey: {
    type: String,
    required: true,
    index: true
  }
}, {
  timestamps: true
});

urlSchema.index({ shortId: 1, 'clicks.timestamp': -1 });
urlSchema.index({ partitionKey: 1, createdAt: -1 });

urlSchema.virtual('topReferrers').get(function() {
  const referrerCounts = {};
  
  this.clicks.forEach(click => {
    if (click.referrer) {
      try {
        const domain = new URL(click.referrer).hostname;
        referrerCounts[domain] = (referrerCounts[domain] || 0) + 1;
      } catch (e) {
        // skip invalid referrer
      }
    }
  });
  
  return Object.entries(referrerCounts)
    .sort(([,a], [,b]) => b - a)
    .slice(0, 5)
    .map(([domain, count]) => ({ domain, count }));
});

urlSchema.methods.addClick = function(clickData) {
  this.clicks.push(clickData);
  this.clickCount += 1;
  this.lastAccessed = new Date();
  return this.save();
};

urlSchema.methods.getAnalytics = function() {
  return {
    shortId: this.shortId,
    originalUrl: this.originalUrl,
    clickCount: this.clickCount,
    lastAccessed: this.lastAccessed,
    createdAt: this.createdAt,
    topReferrers: this.topReferrers
  };
};

module.exports = mongoose.model('Url', urlSchema);
