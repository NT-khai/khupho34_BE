import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthUser } from '../authentication/auth-payload.js';
import { users_role } from '../generated/prisma/enums.js';

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    return user?.role === users_role.SUPER_ADMIN;
  }
}
