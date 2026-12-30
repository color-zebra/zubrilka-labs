// Инструмент «найти квартиру».
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { findFlats } from './flats.ts';
import { listOf, safely, say } from './output.ts';

export function addSearch(server: McpServer) {
  // Инструмента пока нет.
}
