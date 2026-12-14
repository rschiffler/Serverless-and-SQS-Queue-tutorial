import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({});

export const processExport = async (event) => {
  const message = event.Records[0];

  console.log('received', message.messageId, message.body);

  const body = JSON.parse(message.body);
  const worksheetId = body.jobData.worksheetId;

  const input = {
    Bucket: process.env.EXPORT_BUCKET,
    Key: `exports/${worksheetId}.json`,
    Body: JSON.stringify({ worksheetId, exportedAt: new Date().toISOString() }),
    ContentType: 'application/json',
  };

  const command = new PutObjectCommand(input);
  await client.send(command);
};
