import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';

const sqs = new SQSClient({});

export const requestExport = async (event) => {
  console.log('stage:', event.requestContext?.stage, 'resource:', event.resource);

  let worksheetId;

  try {
    const body = JSON.parse(event.body ?? '{}');
    worksheetId = body?.worksheetId;

    if (!worksheetId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'worksheetId is required' }),
      };
    }
  } catch {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'worksheetId is required' }),
    };
  }

  try {
    const input = {
      QueueUrl: process.env.EXPORT_QUEUE_URL,
      MessageBody: JSON.stringify({
        jobData: { worksheetId },
      }),
    };
    const sendMessageCommand = new SendMessageCommand();

    const response = await client.send(command);
    if (response) {
      return {
        statusCode: 202,
        body: JSON.stringify({ worksheetId, status: 'queued' }),
      };
    }
  } catch (error) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: error.MessageBody }),
    };
  }

  return {
    statusCode: 400,
    body: JSON.stringify({ error: 'Something went wrong' }),
  };
};
