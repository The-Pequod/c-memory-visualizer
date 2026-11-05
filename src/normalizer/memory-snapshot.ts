/**
 * 모든 handler가 최종적으로 반환해야 하는 규격 인터페이스
 * v0.1
 */
export interface MemorySnapshot{
    
    threads: ThreadSnapshot[];
    statics: StaticSnapshot;
    globals: GlobalSnapshot;
    heapBlockSnapshots: HeapBlockSnapshot[]; 
}

//
export interface StaticSnapshot{
    variables: VariableSnapshot[];
}

//
export interface GlobalSnapshot{
    variables: VariableSnapshot[];
}

//
export interface ThreadSnapshot{
    threadId: number;
    frames: FrameSnapshot[];  
}

//
export interface FrameSnapshot{
    frameId: number;
    name: string;
    variables: VariableSnapshot[];
}

//
export interface VariableSnapshot{

    /** 변수 이름 */
    name?: string;

    /** 변수 타입(ex: int, int*) */
    type?: string | undefined;

    /** 변수 크기(byte) */
    byteSize?: number;

    /** 변수가 갖고 있는 값 */
    value: string | undefined;

    /** 변수가 위치한 주소 */
    address?: string | undefined;

    /** 포인터 또는 참조 타입일 때 가리키는 대상의 메모리 주소 */
    targetAddress?: string | undefined;

    //
    targetValue?: string | undefined;
    
    /** 위치한 메모리 영역(미확인 시 'unknown') */
    memoryRegion?: 'stack' | 'data' | 'rdata' | 'unknown';

    /** 구조체일 경우 member 정보 */
    members?: VariableSnapshot[];

    /** 배열일 경우 element 정보 */
    elements?: VariableSnapshot[];
}

//
export interface HeapBlockSnapshot{
    // 할당된 블록의 시작 주소
    address: string;
    // 할당된 블록 전체 크기
    byteSize: number;
}