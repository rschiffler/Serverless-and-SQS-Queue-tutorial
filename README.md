# Serverless and SQS Queue Tutorial

A small AWS Lambda + SQS example built with the [Serverless Framework](https://www.serverless.com/).
It exposes an HTTP endpoint that accepts a worksheet export request and drops a message on an
SQS queue for asynchronous processing, with a dead-letter queue for messages that repeatedly fail.

## Architecture

```
POST /exports
     │
     ▼
requestExport (Lambda, Node.js 24)
     │  sqs:SendMessage
     ▼
 ExportQueue  ──(maxReceiveCount: 3)──▶  ExportDeadLetterQueue
```

The export worker itself is not part of this stack yet — this tutorial stops at enqueuing the job.

## Prerequisites

- Node.js 24+
- An AWS account and a configured credentials profile
- The Serverless Framework CLI

```bash
npm install
```

`node_modules/`, `.serverless/`, and build output are ignored by Git.

## Configuration

`serverless.yml` defines the deployment settings:

| Setting     | Value                 |
| ----------- | --------------------- |
| Service     | `worksheet-export`    |
| Runtime     | `nodejs24.x`          |
| Region      | `ap-southeast-2`      |
| AWS profile | `learn`               |
| Stage       | `${opt:stage, 'dev'}` |

Change `provider.profile` and `provider.region` to match your own AWS setup before deploying.
The Lambda receives the queue URL through the `EXPORT_QUEUE_URL` environment variable and is granted
`sqs:SendMessage` on `ExportQueue` only.

## API

### `POST /exports`

Request body:

```json
{
  "worksheetId": "abc"
}
```

Responses:

| Status | Body                                           | Meaning                         |
| ------ | ---------------------------------------------- | ------------------------------- |
| `202`  | `{ "worksheetId": "abc", "status": "queued" }` | Message accepted onto the queue |
| `400`  | `{ "error": "worksheetId is required" }`       | Missing/invalid JSON, or no ID  |

Queued message body:

```json
{
  "jobData": {
    "worksheetId": "abc"
  }
}
```

## Usage

Run the function locally with the sample event in `event.json`:

```bash
npx serverless invoke local --function requestExport --path event.json
```

### Deploying

Deploy only the `requestExport` function code. This is faster and skips CloudFormation, but it
**will not** create or update the SQS queues, IAM role, or API Gateway routes:

```bash
npx serverless deploy function -f requestExport
```

Do a full deploy of all infrastructure to the default `dev` stage. Use this for the first deploy,
or any time `serverless.yml` changes:

```bash
npx serverless deploy
```

Deploy to another stage:

```bash
npx serverless deploy --stage prod
```

Remove the stack:

```bash
npx serverless remove
```

## Project structure

```
.
├── handler.mjs        # Lambda handler: validates input, sends SQS message
├── serverless.yml     # Service config, IAM, function, queue + DLQ
├── event.json         # Sample event for local invocation
├── package.json       # Scripts and dev dependencies
└── .prettierrc.json   # Formatting rules
```

## Formatting

```bash
npm run format        # write formatting fixes
npm run format:check  # verify formatting
```
