import { Module } from '@nestjs/common';
import { PhotosController } from './photos.controller.ts';
import { PhotosPage } from './photos.page.ts';

@Module({ controllers: [PhotosController, PhotosPage] })
export class PhotosModule {}
