// test code

#include <stdio.h>
#include <stdlib.h>

int test = 1;
char buffer[1024 * 1024] ={1};
const char *ptr = "hello";
const int limit = 100;
static int count = 30;

void foo(void)
{
    static int count = 20;
    int localnum = 2;
    printf("localnum: %d\n", localnum);

    // 이 줄에 중단점
    printf("foo: count=%d, address=%p, test=%d\n",
           count, (void*)&count, test);
}

void printFileCount(void)
{
    printf("file count=%d, address=%p\n", count, (void*)&count);
}

int main(void)
{
    static int count = 10;
    int localnum = 1;
    int* localPtr = NULL;
    int *heapPtr = malloc(1024 * 1024);

    if(heapPtr == NULL) return 1;

    heapPtr[0] = 42;
    heapPtr[1] = 43;
    heapPtr[2] = 44;
    heapPtr[10] = 52;

    printf("count in main: %p\n", &count);
    printf("heapPtr 자체 주소: %p\n", (void *)&heapPtr);
    printf("힙 대상 주소: %p\n", (void *)heapPtr);
    foo();
    printFileCount();
    printf("main: count=%d, address=%p, test=%d\n",
           count, (void*)&count, test);
    
    free(heapPtr);
    return 0;
}