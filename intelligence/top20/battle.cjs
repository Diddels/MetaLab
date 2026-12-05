'use strict';
const { parentPort } = require('node:worker_threads');
const runner = require('../battle-runner.cjs');
if (parentPort) parentPort.on('message', job => parentPort.postMessage(runner.runJob(job)));
module.exports = runner;
