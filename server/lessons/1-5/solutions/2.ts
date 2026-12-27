import { pipeline } from 'node:stream/promises';

@Get('payouts.csv')
async payouts(@Res() res: Response) {
  res.type('text/csv');
  await pipeline(payoutLines(), res);
}
