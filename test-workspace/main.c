#include <stdio.h>
#include <stdlib.h>

int school_year = 2026;
static int passing_score = 60;

typedef struct Student {
    const char *name;
    int *scores;
    int score_count;
} Student;

static void print_student(const Student *student)
{
    static int report_count = 0;
    int total = 0;

    for (int i = 0; i < student->score_count; i++) {
        total += student->scores[i];
    }

    double average = (double)total / student->score_count;
    report_count++;

    printf("[%d / report %d] %s: %.1f (%s)\n",
           school_year, report_count, student->name, average,
           average >= passing_score ? "PASS" : "FAIL");
}

int main(void)
{
    int initial_scores[2][3] = {{80, 90, 70}, {50, 60, 70}};
    Student students[2] = {{"Kim", NULL, 3}, {"Lee", NULL, 3}};

    students[0].scores = malloc(3 * sizeof(int));
    students[1].scores = calloc(3, sizeof(int));

    if (!students[0].scores || !students[1].scores) {
        free(students[0].scores);
        free(students[1].scores);
        return 1;
    }

    for (int i = 0; i < 2; i++) {
        for (int j = 0; j < 3; j++) {
            students[i].scores[j] = initial_scores[i][j];
        }
    }

    print_student(&students[0]);
    print_student(&students[1]);

    /* Kim의 새 점수를 추가할 공간을 확보합니다. */
    int *new_scores = realloc(students[0].scores, 4 * sizeof(int));

    if (!new_scores) {
        free(students[0].scores);
        free(students[1].scores);
        return 1;
    }

    students[0].scores = new_scores;
    students[0].scores[3] = 100;
    students[0].score_count = 4;

    /* 조회할 학생들을 선택합니다. */
    Student *selected_students[2] = {&students[0], &students[1]};

    for (int i = 0; i < 2; i++) {
        print_student(selected_students[i]);
    }

    for (int i = 0; i < 2; i++) {
        free(students[i].scores);
        students[i].scores = NULL;
        students[i].score_count = 0;
    }

    return 0;
}
