function maxStableWindow(requests: number[], limit: number): number {
    let left = 0;
    let sum = 0;
    let maxLen = 0;

    for (let right = 0; right < requests.length; right++) {
        sum += requests[right];

        while (sum > limit) {
            sum -= requests[left];
            left++;
        }
        maxLen = Math.max(maxLen, right - left + 1);
    }
    return maxLen;
}
let requests = [5,2,4,6,8];

