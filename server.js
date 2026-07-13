const express = require('express');
const cors = require('cors');
const multer = require('multer');
const B2 = require('backblaze-b2');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } });

app.use(cors());
app.use(express.json());

const B2_KEY_ID = process.env.B2_KEY_ID || '0053124acbd4e5d0000000008';
const B2_APP_KEY = process.env.B2_APP_KEY || 'K005jV1S8Ylhlxv/CbiOuYD8HmxRkHk';
const B2_BUCKET_ID = process.env.B2_BUCKET_ID || 'b3d192c41a4c5b9d94fe051d';
const B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || 'SchoolScrollVids';

const b2 = new B2({
  applicationKeyId: B2_KEY_ID,
  applicationKey: B2_APP_KEY
});

let authorized = false;

async function ensureAuth() {
  if (!authorized) {
    await b2.authorize();
    authorized = true;
  }
}

// set CORS on bucket at startup so videos load on the website
async function setupBucketCors() {
  try {
    await ensureAuth();
    await b2.updateBucket({
      bucketId: B2_BUCKET_ID,
      bucketType: 'allPublic',
      corsRules: [{
        corsRuleName: 'allowAll',
        allowedOrigins: ['*'],
        allowedHeaders: ['*'],
        allowedOperations: ['b2_download_file_by_name', 'b2_download_file_by_id', 's3_head'],
        maxAgeSeconds: 86400
      }]
    });
    console.log('B2 CORS rules configured');
  } catch (err) {
    console.error('Failed to set CORS:', err.message);
  }
}

// upload endpoint
app.post('/upload', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No video file provided' });

    await ensureAuth();

    const { data: uploadUrl } = await b2.getUploadUrl({ bucketId: B2_BUCKET_ID });

    const ext = req.file.originalname.split('.').pop() || 'mp4';
    const fileName = 'videos/' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.' + ext;

    await b2.uploadFile({
      uploadUrl: uploadUrl.uploadUrl,
      uploadAuthToken: uploadUrl.authorizationToken,
      fileName,
      data: req.file.buffer,
      mime: req.file.mimetype || 'video/mp4'
    });

    const downloadUrl = 'https://f005.backblazeb2.com/file/' + B2_BUCKET_NAME + '/' + fileName;

    res.json({ success: true, url: downloadUrl, fileName });

  } catch (err) {
    console.error('Upload error:', err.message);
    authorized = false;
    res.status(500).json({ error: 'Upload failed: ' + err.message });
  }
});

app.get('/', (req, res) => {
  res.json({ status: 'SchoolScroll API running' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log('Server running on port ' + PORT);
  await setupBucketCors();
});
