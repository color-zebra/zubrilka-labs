@Post()
@HttpCode(200)
async login(
  @Body('email') email: string,
  @Body('code') code: string,
) {
  const key = `attempts:${email.toLowerCase()}`;
  const replies = await quickly(
    redis
      .multi()
      .set(key, 0, { EX: 900, NX: true })
      .incr(key)
      .exec(),
  );
  const attempts = Number(replies?.[1] ?? 0);
  if (attempts > 5) {
    throw new HttpException(
      'Слишком много попыток',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (code !== CODE) {
    throw new UnauthorizedException(
      'Код не подошёл',
    );
  }
  await quickly(redis.del(key));
  return { email };
}
