import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    // Retry logic to handle "database system is starting up" during Docker init
    const maxRetries = 10;
    const retryDelay = 1000; // 1 second

    for (let i = 0; i < maxRetries; i++) {
      try {
        await this.$connect();
        this.logger.log('Successfully connected to database');
        return;
      } catch (error) {
        if (i === maxRetries - 1) {
          throw error; // Throw on the last attempt
        }
        this.logger.warn(
          `Database connection failed (attempt ${i + 1}/${maxRetries}). Retrying in ${retryDelay}ms...`,
        );
        await new Promise(resolve => setTimeout(resolve, retryDelay));
      }
    }
  }
}