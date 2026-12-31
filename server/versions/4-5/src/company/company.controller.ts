import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { transaction } from '../db/index.ts';
import { enter } from './enter.ts';
import { takeNote } from './note.ts';
import { openWork, whoWorks } from './staff-sessions.ts';

@Controller('company')
export class CompanyController {
  /** Сотрудник вернулся от своей компании с кодом: { code }. */
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { code: string }, @Res({ passthrough: true }) response: Response) {
    const note = await takeNote(body.code);
    return transaction(async (tx) => {
      const staff = await enter(tx, note);
      await openWork(tx, staff.id, response);
      return { name: staff.name };
    });
  }

  @Get('me')
  async me(@Req() request: Request) {
    const { name, email, department, role } = await whoWorks(request);
    return { name, email, department, role };
  }
}
