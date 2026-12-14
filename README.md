# Serverless and SQS Queue Tutorial

A small AWS Lambda + SQS + S3 example built with the [Serverless Framework](https://www.serverless.com/).
It exposes an HTTP endpoint that accepts a worksheet export request and drops a message on an
SQS queue. A worker Lambda takes each message off the queue and writes a JSON file to S3.
Messages that fail repeatedly go to a dead-letter queue.

## Architecture

```
POST /exports
     │
     ▼
requestExport (Lambda, Node.js 24)
     │  sqs:SendMessage
     ▼
 ExportQueue  ──(maxReceiveCount: 3)──▶  ExportDeadLetterQueue
     │
     │  SQS trigger (batchSize: 1, maximumConcurrency: 2)
     ▼
processExport (Lambda, Node.js 24)
     │  s3:PutObject
     ▼
 ExportBucket  →  exports/<worksheetId>.json
```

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

Both functions get these environment variables:

| Variable           | Value                           |
| ------------------ | ------------------------------- |
| `EXPORT_QUEUE_URL` | URL of `ExportQueue` (`!Ref`)   |
| `EXPORT_BUCKET`    | Name of `ExportBucket` (`!Ref`) |

Both functions share one IAM role. It grants:

- `sqs:SendMessage` on `ExportQueue`
- `s3:PutObject` on the objects in `ExportBucket` (`ExportBucket.Arn/*`)

Serverless adds `sqs:ReceiveMessage`, `sqs:DeleteMessage` and `sqs:GetQueueAttributes` for the
`sqs` event itself. Because the role is shared, each function can do what the other can. A
least-privilege setup would give each function its own role.

## API

### `POST /exports`

Request body:

```json
{
  "worksheetId": "abc"
}
```

Responses:

| Status | Body                                           | Meaning                                         |
| ------ | ---------------------------------------------- | ----------------------------------------------- |
| `202`  | `{ "worksheetId": "abc", "status": "queued" }` | Message accepted onto the queue                 |
| `400`  | `{ "error": "worksheetId is required" }`       | Missing/invalid JSON, or no ID                  |
| `500`  | `{ "error": "Could not queue export" }`        | SQS send failed. The details are logged as JSON |

A `202` means the job is queued, not done. If the worker fails later, the caller is not told.

Queued message body:

```json
{
  "jobData": {
    "worksheetId": "abc"
  }
}
```

## Worker

`processExport` gets one message per invocation (`batchSize: 1`). It parses the body and writes
`exports/<worksheetId>.json` to `ExportBucket`, with the worksheet ID and an `exportedAt` timestamp.

- **Errors are not caught.** A thrown error tells SQS the job failed. The message becomes visible
  again after the 60-second visibility timeout and is retried.
- **After 3 receives**, SQS moves the message to `ExportDeadLetterQueue`. To replay it after a fix,
  use **Start DLQ redrive** in the SQS console. A redriven message starts with a fresh receive count.
- **One key per worksheet ID.** A duplicate message overwrites the same file, so processing a job
  twice is safe (idempotent).
- **`maximumConcurrency: 2`** caps how many workers the SQS poller starts. Without it, a backlog can
  use the whole account concurrency pool and the API gets throttled. The cap reserves nothing.

## Usage

Run the function locally with the sample event in `event.json`:

```bash
serverless invoke local --function requestExport --path event.json
```

This uses your own AWS credentials, so it sends a real message to the deployed queue.

### Deploying

Deploy only one function's code. This is faster and skips CloudFormation, but it
**will not** create or update the queues, the bucket, the IAM role, or API Gateway routes:

```bash
serverless deploy function -f requestExport
serverless deploy function -f processExport
```

Do a full deploy of all infrastructure to the default `dev` stage. Use this for the first deploy,
or any time `serverless.yml` changes:

```bash
serverless deploy
```

Deploy to another stage:

```bash
serverless deploy --stage prod
```

Remove the stack. Empty the export bucket first, or the removal fails:

```bash
aws s3 rm s3://<export-bucket-name> --recursive --profile learn
serverless remove
```

## Project structure

```
.
├── handler.mjs        # API Lambda: validates input, sends SQS message
├── worker.mjs         # Worker Lambda: reads SQS message, writes JSON to S3
├── serverless.yml     # Service config, IAM, functions, queue + DLQ, bucket
├── event.json         # Sample event for local invocation
├── package.json       # Scripts and dev dependencies
└── .prettierrc.json   # Formatting rules
```

## Formatting

```bash
npm run format        # write formatting fixes
npm run format:check  # verify formatting
```

## What I did today

1. I installed the serverless framework on my personal laptop, registered a serverless account and created a free AWS account for the setup.
2. During the exercise I created a serverless.yml file with one function that accepted http post requests and handled those requests in handler.mjs. Each request needed to pass in a worksheetId. I then extended the handler to place incoming requests onto an SQS queue and handled error cases. I extended the SQS config by adding a dead letter queue for failed tries and added a worker.mjs function which picks up items from the SQS queue and turned the worksheetId into a json file in an S3 bucket.
3. I went through CloudFormation to see what resources serverless.yml generates
4. I created a second copy of my stack called “rose” and saw a separate stack and url. I then deleted this stack.
5. I removed s3:PutObject to cause an AccessDenied error which I saw in the logs and I saw the message move to the DLQ after 3 receives. I found the 3 failed attempts with a query in CloudWatch Logs Insights (Log Analytics). I restored s3:PutObject and was then able to redrive the message which moved it back to the source queue to retry successfully
6. I found out my account's Lambda concurrency limit was 10 so I sent 200 requests to the http endpoint which caused processExport to take all 10 slots causing the requestExport requests to fail. So I added maximumConcurrency: 2 to the processExport config in serverless.yml which sets a maximum of 2 slots for processing and keeps 8 available for http requests. It took several minutes to process all requests but they did eventually all go through.
7. I tidied up all the created resources and checked billing
