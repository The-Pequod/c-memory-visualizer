import { NormalizedVariable } from "./normalized-variable";

/**
 * NormalizedVariable 후처리기
 */
export class PostProcessor{

    /**
     * 1차 정규화된 변수 정보를 시각화에 적합하도록 후처리합니다.
     * @param variable 1차 정규화된 변수 정보
     * @returns 시각화에 사용될 최종 정규화된 변수 정보
     */
    public process(variable: NormalizedVariable): NormalizedVariable{
        return variable;
    }
}