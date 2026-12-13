import { NextRequest } from 'next/server';
import { prisma } from '@/app/db';
import { sloganUpdateSchema } from '@/lib/validations';
import { requireAdmin } from '@/app/api/_lib/admin';
import { getRequestId, errorResponse, successResponse } from '@/lib/api';
import { recordRequest } from '@/lib/observability';
import { DEFAULT_SLOGAN } from '@/lib/slogan';
import { extractIdempotencyKey, getCachedIdempotentResponse, withIdempotency } from '@/lib/idempotency';

export async function GET(req: NextRequest) {
    const requestId = getRequestId(req);
    const start = performance.now();
    try {
        const slogan = await prisma.slogan.findUnique({ where: { id: 1 } });
        recordRequest('GET', '/api/slogan', 200, performance.now() - start, requestId);
        return successResponse({ text: slogan?.text ?? DEFAULT_SLOGAN });
    } catch (error) {
        console.error('Slogan fetch error:', error);
        recordRequest('GET', '/api/slogan', 500, performance.now() - start, requestId);
        return errorResponse('Server error', 500, 'SLOGAN_FETCH_ERROR');
    }
}

export async function POST(req: NextRequest) {
    const requestId = getRequestId(req);
    const start = performance.now();
    try {
        const { session } = await requireAdmin();
        if (!session) {
            recordRequest('POST', '/api/slogan', 401, performance.now() - start, requestId);
            return errorResponse('Unauthorized', 401, 'UNAUTHORIZED');
        }
        
        const idempotencyKey = extractIdempotencyKey(req);
        if (idempotencyKey) {
            const cached = getCachedIdempotentResponse(idempotencyKey);
            if (cached) {
                recordRequest('POST', '/api/slogan', cached.status, performance.now() - start, requestId);
                // Replay must use the same {data: …} envelope as the original
                // create path (successResponse) — consistent client contract.
                return successResponse(cached.response, cached.status);
            }
        }
        
        const body = await req.json();
        const validation = sloganUpdateSchema.safeParse(body);
        
        if (!validation.success) {
            recordRequest('POST', '/api/slogan', 400, performance.now() - start, requestId);
            return errorResponse('Invalid input', 400, 'VALIDATION_ERROR', validation.error.issues);
        }
        
        const { slogan } = validation.data;
        
        const update = async () => {
            const updated = await prisma.slogan.upsert({
                where: { id: 1 },
                update: { text: slogan },
                create: { id: 1, text: slogan },
            });
            return { response: { message: 'Slogan updated', text: updated.text }, status: 200 as const };
        };

        const { response, status } = idempotencyKey
            ? await withIdempotency(idempotencyKey, update)
            : await update();

        recordRequest('POST', '/api/slogan', status, performance.now() - start, requestId);
        return successResponse(response, status);
    } catch (error) {
        console.error('Slogan update error:', error);
        recordRequest('POST', '/api/slogan', 500, performance.now() - start, requestId);
        return errorResponse('Server error', 500, 'SLOGAN_UPDATE_ERROR');
    }
}
