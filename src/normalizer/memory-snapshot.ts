/**
 * 모든 handler가 최종적으로 반환해야 하는 규격 인터페이스
 * v0.1
 */
export interface MemorySnapshot{
    
    threads: ThreadSnapshot[];
    statics: StaticSnapshot;
    globals: GlobalSnapshot;
    heapBlocks: HeapBlockSnapshot[]; 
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
    
    //
    scopeName: string;

    /** 변수 이름 */
    name: string;

    /** 변수 타입(ex: int, int*) */
    type: string | undefined;

    /** 변수 크기(byte) */
    byteSize: number;

    /** 변수가 갖고 있는 값 */
    value: string | undefined;

    /** 변수가 위치한 주소 */
    address: string | undefined;

    /** 포인터 또는 참조 타입일 때 가리키는 대상의 메모리 주소 */
    targetAddress: string | undefined;

    //
    targetValue: string | undefined;
    
    /** 위치한 메모리 영역(미확인 시 'unknown') */
    memoryRegion: 'stack' | 'data' | 'rdata' | 'unknown';
}

//
export interface HeapBlockSnapshot{
    // 할당된 블록의 시작 주소
    address: string;
    // 할당된 블록 전체 크기
    byteSize: number;
    // 할당된 블록 원소 타입
    type: string | undefined;
    // 원소 타입 크기
    elementByteSize: number | undefined;
    // 할당된 블록 시작 주소부터 크기만큼 읽은 원시 바이트
    bytes: number[] | undefined;
}