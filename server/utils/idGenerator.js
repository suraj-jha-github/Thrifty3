const crypto = require('crypto');

class SnowflakeIdGenerator {
  constructor(machineId = 0) {
    this.machineId = machineId & 0x3FF;
    this.sequence = 0;
    this.lastTimestamp = 0;
    this.epoch = new Date('2023-01-01').getTime();
  }

  generate() {
    let timestamp = Date.now() - this.epoch;

    if (timestamp < this.lastTimestamp) {
      throw new Error('Clock moved backwards');
    }

    if (timestamp === this.lastTimestamp) {
      this.sequence = (this.sequence + 1) & 0xFFF;
      if (this.sequence === 0) {
        while (timestamp <= this.lastTimestamp) {
          timestamp = Date.now() - this.epoch;
        }
      }
    } else {
      this.sequence = 0;
    }

    this.lastTimestamp = timestamp;

    const id = (timestamp << 22) | (this.machineId << 12) | this.sequence;
    return id;
  }
}

class Base62Encoder {
  constructor() {
    this.alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  }

  encode(num) {
    if (num === 0) return '0';
    
    let encoded = '';
    while (num > 0) {
      encoded = this.alphabet[num % 62] + encoded;
      num = Math.floor(num / 62);
    }
    return encoded;
  }

  decode(str) {
    let decoded = 0;
    for (let i = 0; i < str.length; i++) {
      decoded = decoded * 62 + this.alphabet.indexOf(str[i]);
    }
    return decoded;
  }
}

class HashIdGenerator {
  constructor() {
    this.base62 = new Base62Encoder();
  }

  generate(url, timestamp) {
    const input = `${url}-${timestamp}-${Math.random()}`;
    const hash = crypto.createHash('sha256').update(input).digest('hex');
    
    const hashNum = parseInt(hash.substring(0, 8), 16);
    return this.base62.encode(hashNum);
  }
}

class DistributedIdGenerator {
  constructor(machineId = 0) {
    this.snowflake = new SnowflakeIdGenerator(machineId);
    this.base62 = new Base62Encoder();
    this.hashGenerator = new HashIdGenerator();
  }

  generateSnowflakeId() {
    const id = this.snowflake.generate();
    return this.base62.encode(id);
  }

  generateHashId(url) {
    const timestamp = Date.now();
    return this.hashGenerator.generate(url, timestamp);
  }

  generatePartitionKey(shortId) {
    const hash = crypto.createHash('md5').update(shortId).digest('hex');
    return hash.substring(0, 4);
  }

  static getMachineId() {
    return parseInt(process.env.MACHINE_ID || Math.floor(Math.random() * 1024));
  }
}

module.exports = {
  DistributedIdGenerator,
  SnowflakeIdGenerator,
  Base62Encoder,
  HashIdGenerator
};
