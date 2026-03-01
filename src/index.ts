import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import callsRouter from './routes/earningsCalls';
import layoutRouter from './routes/layoutParser';
import documentsRouter from './routes/documents';

const app = express();
const PORT = process.env.PORT || 3002;

app.use(cors());
app.use(express.json());

app.use('/api', callsRouter);
app.use('/api', layoutRouter);
app.use('/api', documentsRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
