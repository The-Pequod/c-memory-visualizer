/**
 * 모든 handler가 최종적으로 반환해야 하는 규격 인터페이스
 * v0.1
 */
export interface NormalizedVariable{
    
    /** 변수 이름 */
    name: string;

    /** 변수 타입(ex: int, int*) */
    type: string;

    /** 변수 크기(byte) */
    byteSize: number;

    /** 변수가 갖고 있는 값 */
    value: string;

    /** 변수가 위치한 주소 */
    address: string;

    /** 포인터 여부 flag */
    isPointer?: boolean;

    /** 포인터 또는 참조 타입일 때 가리키는 대상의 메모리 주소 */
    targetAddress?: string;

    /** 위치한 메모리 영역(미확인 시 'unknown') */
    memoryRegion?: 'stack' | 'heap' | 'data' | 'unknown';
}