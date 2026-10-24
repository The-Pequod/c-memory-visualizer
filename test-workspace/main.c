#include <stdlib.h>

int shared = 100;
static int count = 30;

typedef struct Item {
    int id;
    int *link;
} Item;

static int file_count(void)
{
    return count;
}

static void checkpoint(int stage)
{
    static int count = 20;
    volatile int marker = stage + count; // 이 줄에 중단점
    (void)marker;
}

int main(void)
{
    static int count = 10;
    int shared = 200;
    int fileCount = file_count();
    int matrix[2][3] = {{1, 2, 3}, {4, 5, 6}};

    int *numbers = malloc(3 * sizeof *numbers);
    void *raw = malloc(16);
    int *zeros = calloc(4, sizeof *zeros);

    if (!numbers || !raw || !zeros) {
        free(numbers);
        free(raw);
        free(zeros);
        return 1;
    }

    numbers[0] = 10;
    numbers[1] = 20;
    numbers[2] = 30;

    void *alias = numbers;
    Item item = {1, numbers};
    Item items[2] = {{2, &shared}, {3, numbers}};
    int *links[2] = {&shared, numbers};

    checkpoint(1);

    int *grown = realloc(numbers, 6 * sizeof *numbers);
    if (!grown) {
        free(numbers);
        free(raw);
        free(zeros);
        return 1;
    }

    numbers = grown;
    numbers[3] = 40;
    numbers[4] = 50;
    numbers[5] = 60;

    // realloc으로 주소가 바뀌었을 수 있으므로 연결 갱신
    alias = numbers;
    item.link = numbers;
    items[1].link = numbers;
    links[1] = numbers;
    checkpoint(2);

    free(raw);
    raw = NULL;
    checkpoint(3);

    free(numbers);
    free(zeros);
    numbers = NULL;
    zeros = NULL;
    grown = NULL;
    alias = NULL;
    item.link = NULL;
    items[1].link = NULL;
    links[1] = NULL;
    checkpoint(4);

    return 0;
}