'use strict';
const { parentPort } = require('node:worker_threads');
const { runJob } = require('./battle-runner.cjs');
parentPort.on('message', job => parentPort.postMessage(runJob(job)));
