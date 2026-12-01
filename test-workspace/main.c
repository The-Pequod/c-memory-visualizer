#include <stdio.h>



struct Privacy{
    double height;
    double weight;
    char name[30];
};

struct School{
    char university[30];
    int grade;
};
struct Student{
    struct Privacy p_info;
    struct School s_info;
};

int main(void)
{
    int num = 3;
    int *ptr = &num;
    int arr[200] ={0};
    int arr2[2][3] = {0};

    printf("%p", &arr);
    printf("%p", &arr2);
    printf("%d", *ptr);
    struct Student kim={{170, 50, "nobody"}, {"Seoul", 1}};
    printf("%p", &kim);
    return 0;
}